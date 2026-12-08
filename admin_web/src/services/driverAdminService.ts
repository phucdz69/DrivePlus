import { getSupabase, supabase } from '@/lib/supabase'
import { isDriverEffectivelyOnline } from '@/lib/driverPresence'

export interface DriverRow {
  id: string
  full_name: string
  phone: string
  email: string
  avatar_url?: string | null
  driver_code?: string
  license_number: string
  license_class: string
  national_id?: string
  vehicle_plate: string
  vehicle_make: string
  vehicle_model: string
  vehicle_seats: number
  vehicle_type?: string
  status: 'pending' | 'approved' | 'suspended'
  is_online: boolean
  lat?: number | null
  lng?: number | null
  heading?: number | null
  location_updated_at?: string | null
  active_services?: string[]
  created_at: string
  updated_at?: string
  rating: number
  completed_trips: number
  is_busy: boolean
}

export const listDrivers = async (filter?: {
  status?: string
  search?: string
}): Promise<{ data: DriverRow[] | null; error: Error | null }> => {
  try {
    const client = getSupabase()
    let query = client
      .from('admin_drivers_v')
      .select('*')
      .order('created_at', { ascending: false })

    if (filter?.status && filter.status !== 'all') {
      query = query.eq('status', filter.status)
    }

    if (filter?.search) {
      const s = filter.search.trim()
      query = query.or(
        `full_name.ilike.%${s}%,phone.ilike.%${s}%,vehicle_plate.ilike.%${s}%,driver_code.ilike.%${s}%`
      )
    }

    const { data, error } = await query

    if (error) {
      // Fallback nếu view admin_drivers_v chưa được tạo trong DB
      console.warn('admin_drivers_v error, fallback to direct query:', error.message)
      let fallbackQuery = client
        .from('drivers')
        .select(`
          id,
          license_number,
          license_class,
          vehicle_plate,
          vehicle_make,
          vehicle_model,
          vehicle_seats,
          status,
          is_online,
          lat,
          lng,
          heading,
          location_updated_at,
          created_at
        `)
        .order('created_at', { ascending: false })

      if (filter?.status && filter.status !== 'all') {
        fallbackQuery = fallbackQuery.eq('status', filter.status)
      }

      const fallbackRes = await fallbackQuery
      if (fallbackRes.error) throw fallbackRes.error

      const driverIds = (fallbackRes.data || []).map((d: any) => d.id)
      let profMap: Record<string, any> = {}
      if (driverIds.length > 0) {
        const { data: profs } = await client
          .from('profiles')
          .select('id, full_name, phone, email, avatar_url')
          .in('id', driverIds)
        ;(profs || []).forEach((p: any) => {
          profMap[p.id] = p
        })
      }

      const mapped: DriverRow[] = (fallbackRes.data || []).map((row: any) => {
        const p = profMap[row.id] || {}
        return {
          id: row.id,
          full_name: p.full_name || 'Tài xế',
          phone: p.phone || '',
          email: p.email || '',
          avatar_url: p.avatar_url,
          driver_code: 'DP-' + row.id.slice(0, 6).toUpperCase(),
          license_number: row.license_number,
          license_class: row.license_class,
          vehicle_plate: row.vehicle_plate,
          vehicle_make: row.vehicle_make,
          vehicle_model: row.vehicle_model,
          vehicle_seats: row.vehicle_seats || 4,
          status: row.status,
          is_online: isDriverEffectivelyOnline({
            is_online: row.is_online,
            location_updated_at: row.location_updated_at,
            is_busy: false,
          }),
          lat: row.lat,
          lng: row.lng,
          heading: row.heading,
          location_updated_at: row.location_updated_at,
          created_at: row.created_at,
          rating: 4.5,
          completed_trips: 0,
          is_busy: false,
        }
      })

      return { data: mapped, error: null }
    }

    const normalized = ((data as DriverRow[]) || []).map((row) => ({
      ...row,
      is_online: isDriverEffectivelyOnline(row),
    }))
    return { data: normalized, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const setDriverStatus = async (
  driverId: string,
  status: 'pending' | 'approved' | 'suspended',
  reason?: string
): Promise<{ data: any; error: Error | null }> => {
  try {
    const client = getSupabase()
    const { data, error } = await client.rpc('admin_set_driver_status', {
      p_driver_id: driverId,
      p_status: status,
      p_reason: reason || null,
    })

    if (error) {
      // Fallback update trực tiếp nếu chưa nạp RPC
      console.warn('RPC admin_set_driver_status error, trying direct update:', error.message)
      const res = await client
        .from('drivers')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', driverId)
        .select()
        .single()
      if (res.error) throw res.error
      return { data: res.data, error: null }
    }

    return { data, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const getPendingDriversCount = async (): Promise<number> => {
  try {
    const client = getSupabase()
    const { count, error } = await client
      .from('drivers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
    if (error) return 0
    return count ?? 0
  } catch {
    return 0
  }
}

export const getAutoApprove = async (): Promise<boolean> => {
  try {
    const client = getSupabase()
    const { data, error } = await client
      .from('driver_settings')
      .select('auto_approve')
      .eq('id', true)
      .maybeSingle()
    if (!error && data) return Boolean(data.auto_approve)

    // Fallback đọc bản ghi set_auto_approve mới nhất từ admin_audit_log nếu bảng driver_settings chưa mở SELECT cho admin
    const { data: logRow } = await client
      .from('admin_audit_log')
      .select('payload')
      .eq('action', 'set_auto_approve')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (logRow?.payload && typeof logRow.payload.auto_approve === 'boolean') {
      return Boolean(logRow.payload.auto_approve)
    }
    return false
  } catch {
    return false
  }
}

export const setAutoApprove = async (enabled: boolean): Promise<{ data: boolean | null; error: Error | null }> => {
  try {
    const client = getSupabase()
    const { data, error } = await client.rpc('admin_set_auto_approve', { p_auto: enabled })
    if (error) throw error
    return { data: Boolean(data), error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const subscribeToDrivers = (onChange: () => void) => {
  if (!supabase) return () => {}
  const client = supabase
  const channel = client
    .channel(`admin_drivers_sub_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => {
      onChange()
    })
    .subscribe()

  return () => {
    client.removeChannel(channel)
  }
}
