import { getSupabase, supabase } from '@/lib/supabase'
import { isDriverEffectivelyOnline } from '@/lib/driverPresence'

export interface BookingStop {
  address: string
  lat: number
  lng: number
  type: 'pickup' | 'dropoff'
}

export interface BookingRow {
  id: string
  user_id: string
  driver_id?: string | null
  service_type: string
  status: 'pending' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled'
  pickup_address: string
  pickup_lat: number
  pickup_lng: number
  dropoff_address: string
  dropoff_lat: number
  dropoff_lng: number
  scheduled_at?: string | null
  car_type?: string | null
  estimated_price?: number | null
  distance_km?: number | null
  payment_method?: string | null
  note?: string | null
  stops?: BookingStop[]
  details?: Record<string, any>
  created_at: string
  accepted_at?: string | null
  arrived_at?: string | null
  started_at?: string | null
  completed_at?: string | null
  // Join fields
  customer_name?: string
  customer_phone?: string
  customer_email?: string
  driver_name?: string
  driver_phone?: string
  vehicle_plate?: string
  vehicle_make?: string
  vehicle_model?: string
  driver_lat?: number | null
  driver_lng?: number | null
  driver_heading?: number | null
  pending_offer_id?: string
  pending_offer_driver_id?: string
  pending_offer_expires_at?: string
  pending_driver_name?: string
}

export interface CandidateDriver {
  driver_id: string
  driver_name: string
  driver_phone: string
  driver_code?: string
  vehicle_plate: string
  vehicle_make: string
  vehicle_model: string
  vehicle_seats: number
  vehicle_type?: string
  distance_km: number
  lat: number
  lng: number
  heading?: number | null
  rating: number
  location_updated_at?: string | null
  is_busy: boolean
  active_services?: string[]
}

// Tính khoảng cách Haversine (km) dùng làm fallback phía client
function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

export const listBookings = async (filter?: {
  status?: string
  serviceType?: string
  search?: string
}): Promise<{ data: BookingRow[] | null; error: Error | null }> => {
  try {
    const client = getSupabase()
    let query = client
      .from('admin_bookings_v')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (filter?.status && filter.status !== 'all') {
      query = query.eq('status', filter.status)
    }

    if (filter?.serviceType && filter.serviceType !== 'all') {
      query = query.eq('service_type', filter.serviceType)
    }

    if (filter?.search) {
      const s = filter.search.trim()
      query = query.or(
        `pickup_address.ilike.%${s}%,dropoff_address.ilike.%${s}%,customer_name.ilike.%${s}%,customer_phone.ilike.%${s}%,driver_name.ilike.%${s}%`
      )
    }

    const { data, error } = await query

    if (error) {
      // Fallback query trực tiếp nếu view admin_bookings_v chưa được tạo
      console.warn('admin_bookings_v error, fallback to direct query:', error.message)
      let fallbackQuery = client
        .from('bookings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (filter?.status && filter.status !== 'all') {
        fallbackQuery = fallbackQuery.eq('status', filter.status)
      }
      if (filter?.serviceType && filter.serviceType !== 'all') {
        fallbackQuery = fallbackQuery.eq('service_type', filter.serviceType)
      }

      const res = await fallbackQuery
      if (res.error) throw res.error

      return { data: res.data as BookingRow[], error: null }
    }

    return { data: data as BookingRow[], error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const getDriversInRadius = async (
  bookingId: string,
  radiusKm: number,
  fallbackPickup?: { lat: number; lng: number }
): Promise<{ data: CandidateDriver[] | null; error: Error | null }> => {
  try {
    const client = getSupabase()
    // 1. Thử gọi RPC admin_drivers_in_radius
    const { data, error } = await client.rpc('admin_drivers_in_radius', {
      p_booking_id: bookingId,
      p_radius_km: radiusKm,
    })

    if (!error && Array.isArray(data)) {
      const freshDrivers = (data as CandidateDriver[]).filter((d) =>
        isDriverEffectivelyOnline({
          is_online: true,
          location_updated_at: d.location_updated_at,
          is_busy: d.is_busy,
        })
      )
      return { data: freshDrivers, error: null }
    }

    // 2. Fallback nếu RPC chưa chạy: quét drivers online và tính khoảng cách phía client
    console.warn('RPC admin_drivers_in_radius error, fallback to client haversine calculation:', error?.message)
    const { data: driversData, error: dErr } = await client
      .from('drivers')
      .select(`
        id,
        license_number,
        vehicle_plate,
        vehicle_make,
        vehicle_model,
        vehicle_seats,
        is_online,
        lat,
        lng,
        heading,
        location_updated_at
      `)
      .eq('status', 'approved')
      .eq('is_online', true)
      .not('lat', 'is', null)
      .not('lng', 'is', null)

    if (dErr) throw dErr

    if (!fallbackPickup?.lat || !fallbackPickup?.lng) {
      return { data: [], error: null }
    }

    const driverIds = (driversData || []).map((d: any) => d.id)
    let profMap: Record<string, any> = {}
    if (driverIds.length > 0) {
      const { data: profs } = await client
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', driverIds)
      ;(profs || []).forEach((p: any) => {
        profMap[p.id] = p
      })
    }

    const candidates: CandidateDriver[] = []
    for (const d of driversData || []) {
      if (
        !isDriverEffectivelyOnline({
          is_online: d.is_online,
          location_updated_at: d.location_updated_at,
          is_busy: false,
        })
      ) {
        continue
      }
      const p = profMap[d.id] || {}
      const dLat = Number(d.lat)
      const dLng = Number(d.lng)
      if (isNaN(dLat) || isNaN(dLng)) continue

      const dist = haversineDistance(fallbackPickup.lat, fallbackPickup.lng, dLat, dLng)
      if (dist <= radiusKm) {
        candidates.push({
          driver_id: d.id,
          driver_name: p.full_name || 'Tài xế',
          driver_phone: p.phone || '',
          driver_code: 'DP-' + d.id.slice(0, 6).toUpperCase(),
          vehicle_plate: d.vehicle_plate || '',
          vehicle_make: d.vehicle_make || '',
          vehicle_model: d.vehicle_model || '',
          vehicle_seats: d.vehicle_seats || 4,
          distance_km: dist,
          lat: dLat,
          lng: dLng,
          heading: d.heading,
          rating: 4.8,
          location_updated_at: d.location_updated_at,
          is_busy: false,
        })
      }
    }

    candidates.sort((a, b) => a.distance_km - b.distance_km)
    return { data: candidates, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const forceOfferBooking = async (
  bookingId: string,
  driverId: string,
  ttlSeconds: number = 60
): Promise<{ data: any; error: Error | null }> => {
  try {
    const client = getSupabase()
    const { data, error } = await client.rpc('admin_force_offer', {
      p_booking_id: bookingId,
      p_driver_id: driverId,
      p_ttl_seconds: ttlSeconds,
    })

    if (error) {
      console.warn('RPC admin_force_offer error, trying direct insert fallback:', error.message)
      // Hủy offer pending cũ
      await client
        .from('booking_offers')
        .update({ status: 'cancelled', responded_at: new Date().toISOString() })
        .eq('booking_id', bookingId)
        .eq('status', 'pending')

      // Đọc booking
      const { data: b } = await client.from('bookings').select('*').eq('id', bookingId).single()
      if (!b) throw new Error('Không tìm thấy chuyến')

      // Insert offer mới
      const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString()
      const res = await client.from('booking_offers').insert({
        booking_id: bookingId,
        driver_id: driverId,
        status: 'pending',
        expires_at: expiresAt,
        service_type: b.service_type,
        car_type: b.car_type,
        pickup_address: b.pickup_address,
        pickup_lat: b.pickup_lat,
        pickup_lng: b.pickup_lng,
        dropoff_address: b.dropoff_address,
        dropoff_lat: b.dropoff_lat,
        dropoff_lng: b.dropoff_lng,
        distance_km: b.distance_km,
        estimated_price: b.estimated_price,
      }).select().single()

      if (res.error) throw res.error
      return { data: res.data, error: null }
    }

    return { data, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const subscribeToBookings = (onChange: () => void) => {
  if (!supabase) return () => {}
  const client = supabase
  const channel = client
    .channel(`admin_bookings_sub_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
      onChange()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_offers' }, () => {
      onChange()
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers' }, () => {
      onChange()
    })
    .subscribe()

  return () => {
    client.removeChannel(channel)
  }
}
