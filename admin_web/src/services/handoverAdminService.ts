import { getSupabase } from '@/lib/supabase'

export interface HandoverItem {
  id: string
  source: 'maintenance' | 'booking'
  service_label?: string
  reference_id: string
  phase: 'pickup' | 'return'
  photo_paths: string[]
  photo_urls: (string | null)[]
  checklist: Record<string, any>
  created_by: string
  created_at: string
  driver_name?: string
  driver_phone?: string
  vehicle_info?: string
}

async function createSignedUrlMap(
  client: ReturnType<typeof getSupabase>,
  paths: string[],
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)))
  const urlMap: Record<string, string> = {}
  if (uniquePaths.length === 0) return urlMap

  // Chia batch tối đa 100 path/lần theo khuyến nghị của Supabase Storage
  const chunkSize = 100
  for (let i = 0; i < uniquePaths.length; i += chunkSize) {
    const chunk = uniquePaths.slice(i, i + chunkSize)
    const { data, error } = await client.storage.from('booking-proofs').createSignedUrls(chunk, 3600)
    if (error) {
      console.warn('Lỗi tạo signed URL ảnh bàn giao:', error.message)
      continue
    }
    for (const item of data || []) {
      if (item?.path && item?.signedUrl) {
        urlMap[item.path] = item.signedUrl
      }
    }
  }
  return urlMap
}

export const listHandovers = async (filter?: {
  phase?: string
  source?: string
}): Promise<{ data: HandoverItem[] | null; error: Error | null }> => {
  try {
    const client = getSupabase()

    // 1. Đọc maintenance_handovers (không join profiles để tránh lỗi schema cache của PostgREST)
    const { data: mData, error: mErr } = await client
      .from('maintenance_handovers')
      .select(`
        appointment_id,
        phase,
        photo_paths,
        checklist,
        created_by,
        created_at
      `)
      .order('created_at', { ascending: false })
      .limit(50)

    if (mErr) console.warn('Lỗi đọc maintenance_handovers:', mErr.message)

    // 2. Đọc booking_handovers nếu có
    const { data: bData, error: bErr } = await client
      .from('booking_handovers')
      .select(`
        booking_id,
        phase,
        photo_paths,
        checklist,
        created_by,
        created_at
      `)
      .order('created_at', { ascending: false })
      .limit(50)

    if (bErr) console.warn('Lỗi đọc booking_handovers:', bErr.message)

    // 3. Thu thập ID để đọc thông tin phụ một lần (batching độc lập)
    const allUserIds = Array.from(
      new Set([
        ...(mData || []).map((m: any) => m.created_by),
        ...(bData || []).map((b: any) => b.created_by),
      ].filter(Boolean)),
    )

    const apptIds = Array.from(
      new Set((mData || []).map((m: any) => m.appointment_id).filter(Boolean)),
    )
    const bookIds = Array.from(
      new Set((bData || []).map((b: any) => b.booking_id).filter(Boolean)),
    )

    let profMap: Record<string, any> = {}
    if (allUserIds.length > 0) {
      const { data: pData } = await client
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', allUserIds)
      ;(pData || []).forEach((p: any) => {
        profMap[p.id] = p
      })
    }

    let apptMap: Record<string, any> = {}
    if (apptIds.length > 0) {
      const { data: aData } = await client
        .from('maintenance_appointments')
        .select('id, car_model, license_plate, service_type')
        .in('id', apptIds)
      ;(aData || []).forEach((a: any) => {
        apptMap[a.id] = a
      })
    }

    let bookMap: Record<string, any> = {}
    if (bookIds.length > 0) {
      const { data: bkData } = await client
        .from('bookings')
        .select('id, car_type, service_type')
        .in('id', bookIds)
      ;(bkData || []).forEach((bk: any) => {
        bookMap[bk.id] = bk
      })
    }

    // 4. Tạo Signed URL cho toàn bộ ảnh từ bucket private 'booking-proofs'
    const allPaths = [
      ...(mData || []).flatMap((m: any) => (Array.isArray(m.photo_paths) ? m.photo_paths : [])),
      ...(bData || []).flatMap((b: any) => (Array.isArray(b.photo_paths) ? b.photo_paths : [])),
    ]
    const signedUrlMap = await createSignedUrlMap(client, allPaths)

    const list: HandoverItem[] = []

    for (const m of mData || []) {
      const p = profMap[m.created_by] || {}
      const a = apptMap[m.appointment_id] || {}
      const paths = Array.isArray(m.photo_paths) ? m.photo_paths : []
      list.push({
        id: `m_${m.appointment_id}_${m.phase}`,
        source: 'maintenance',
        service_label: a.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe',
        reference_id: m.appointment_id,
        phase: m.phase,
        photo_paths: paths,
        photo_urls: paths.map((pt: string) => signedUrlMap[pt] || null),
        checklist: m.checklist || {},
        created_by: m.created_by,
        created_at: m.created_at,
        driver_name: p.full_name || 'Tài xế',
        driver_phone: p.phone,
        vehicle_info: a.car_model ? `${a.car_model} (${a.license_plate || '---'})` : undefined,
      })
    }

    for (const b of bData || []) {
      const p = profMap[b.created_by] || {}
      const bk = bookMap[b.booking_id] || {}
      const paths = Array.isArray(b.photo_paths) ? b.photo_paths : []
      list.push({
        id: `b_${b.booking_id}_${b.phase}`,
        source: 'booking',
        service_label: bk.service_type === 'hire_driver' ? 'Thuê tài xế' : 'Chuyến xe',
        reference_id: b.booking_id,
        phase: b.phase,
        photo_paths: paths,
        photo_urls: paths.map((pt: string) => signedUrlMap[pt] || null),
        checklist: b.checklist || {},
        created_by: b.created_by,
        created_at: b.created_at,
        driver_name: p.full_name || 'Tài xế',
        driver_phone: p.phone,
        vehicle_info: bk.service_type === 'hire_driver' ? 'Thuê tài xế lái hộ' : bk.car_type,
      })
    }

    // Sắp xếp giảm dần theo thời gian tạo
    list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

    let filtered = list
    if (filter?.phase && filter.phase !== 'all') {
      filtered = filtered.filter((h) => h.phase === filter.phase)
    }
    if (filter?.source && filter.source !== 'all') {
      filtered = filtered.filter((h) => h.source === filter.source)
    }

    return { data: filtered, error: null }
  } catch (err: any) {
    return { data: null, error: err }
  }
}
