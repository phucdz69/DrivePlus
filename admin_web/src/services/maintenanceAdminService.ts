import { getSupabase, supabase } from '@/lib/supabase'

export interface MaintenanceRow {
  id: string
  user_id: string
  service_type: 'periodic' | 'inspection'
  status: 'pending' | 'quoted' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled'
  package_id?: string | null
  package_name?: string | null
  center_id?: string | null
  center_name?: string | null
  center_address?: string | null
  customer_name: string
  customer_phone: string
  car_model: string
  vehicle_make?: string | null
  vehicle_type?: string | null
  vehicle_name?: string | null
  license_plate?: string | null
  registration_year?: number | null
  last_maintenance?: string | null
  inspection_details?: {
    vehicle_group?: string
    vehicle_group_label?: string
    plate_color?: string
    plate_color_label?: string
    expiry_status?: string
    expiry_status_label?: string
    expiry_date?: string | null
    documents?: string[]
    document_labels?: string[]
    addons?: string[]
    addon_labels?: string[]
    customer_note?: string | null
  } | null
  pickup_address?: string | null
  pickup_latitude?: number | null
  pickup_longitude?: number | null
  transport_fee?: number | null
  repair_quote?: number | null
  negotiated_note?: string | null
  payment_method?: 'cash' | 'wallet' | string | null
  customer_approved_at?: string | null
  scheduled_at: string
  note?: string | null
  driver_id?: string | null
  driver_stage?: 'accepted' | 'arrived' | 'picked_up' | 'at_center' | 'returning' | 'delivered' | null
  driver_accepted_at?: string | null
  created_at: string
  updated_at?: string
  // Joins
  driver_name?: string
  driver_phone?: string
  driver_plate?: string
}

export const listMaintenanceAppointments = async (filter?: {
  serviceType?: string
  status?: string
  search?: string
}): Promise<{ data: MaintenanceRow[] | null; error: Error | null }> => {
  try {
    const client = getSupabase()
    let query = client
      .from('maintenance_appointments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (filter?.serviceType && filter.serviceType !== 'all') {
      query = query.eq('service_type', filter.serviceType)
    }

    if (filter?.status && filter.status !== 'all') {
      query = query.eq('status', filter.status)
    }

    if (filter?.search) {
      const s = filter.search.trim()
      query = query.or(
        `customer_name.ilike.%${s}%,customer_phone.ilike.%${s}%,car_model.ilike.%${s}%,license_plate.ilike.%${s}%,center_name.ilike.%${s}%`
      )
    }

    const { data, error } = await query
    if (error) throw error

    // Lấy thông tin tài xế độc lập để tránh lỗi schema cache của PostgREST
    const driverIds = Array.from(new Set((data || []).map((r: any) => r.driver_id).filter(Boolean)))
    let profileMap: Record<string, { full_name: string; phone: string }> = {}
    if (driverIds.length > 0) {
      const { data: profs } = await client
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', driverIds)
      if (profs) {
        profs.forEach((p: any) => {
          profileMap[p.id] = p
        })
      }
    }

    const mapped: MaintenanceRow[] = (data || []).map((row: any) => {
      const dp = profileMap[row.driver_id] || {}
      return {
        ...row,
        driver_name: dp.full_name || (row.driver_id ? 'Tài xế' : undefined),
        driver_phone: dp.phone || undefined,
      }
    })

    return { data: mapped, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}

export const subscribeToMaintenance = (onChange: () => void) => {
  if (!supabase) return () => {}
  const client = supabase
  const channel = client
    .channel(`admin_maint_sub_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_appointments' }, () => {
      onChange()
    })
    .subscribe()

  return () => {
    client.removeChannel(channel)
  }
}
