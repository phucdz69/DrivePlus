import { supabase, getSupabaseUnavailableError } from './supabaseClient';
import { findCenter } from '../data/maintenanceCenters';

// Đơn bảo dưỡng / đăng kiểm hộ cho tài xế. Mọi hàm trả về { data, error } và không throw.

const unavailable = (operation) => ({ data: null, error: getSupabaseUnavailableError(operation) });

// Gắn tọa độ cơ sở (ưu tiên tọa độ lưu kèm đơn hàng, sau đó tra từ danh sách cơ sở đối tác) vào đơn.
export const normalizeJob = (row) => {
  if (!row) return null;
  const center = findCenter(row.center_id);
  const centerLat =
    row.center_latitude != null
      ? Number(row.center_latitude)
      : row.inspection_details?.center_lat ?? center?.latitude ?? null;
  const centerLng =
    row.center_longitude != null
      ? Number(row.center_longitude)
      : row.inspection_details?.center_lng ?? center?.longitude ?? null;
  return {
    ...row,
    center_lat: centerLat,
    center_lng: centerLng,
  };
};

const withJob = (result) => ({ ...result, data: normalizeJob(result.data) });

// Bảng đơn đang mở quanh tài xế (RPC chỉ trả thông tin cần để quyết định, chưa lộ SĐT/biển số).
export const listOpenMaintenance = async () => {
  if (!supabase) return unavailable('Tải danh sách đơn');
  return supabase.rpc('list_open_maintenance');
};

// Nhận đơn: first-come-first-served, server báo MAINTENANCE_TAKEN nếu có người nhận trước.
export const acceptMaintenance = async (id) => {
  if (!supabase) return unavailable('Nhận đơn');
  return withJob(await supabase.rpc('accept_maintenance', { p_id: id }).single());
};

// Đơn tài xế đang làm (đã nhận, chưa trả xe, chưa bị khách hủy).
export const getMyActiveMaintenance = async () => {
  if (!supabase) return unavailable('Tải đơn đang làm');
  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData?.session?.user?.id;
  if (!uid) return { data: null, error: new Error('Chưa đăng nhập') };

  return withJob(
    await supabase
      .from('maintenance_appointments')
      .select('*')
      .eq('driver_id', uid)
      .not('driver_stage', 'is', null)
      .neq('driver_stage', 'delivered')
      .neq('status', 'cancelled')
      .order('driver_accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
};

export const advanceMaintenance = async (id, nextStage) => {
  if (!supabase) return unavailable('Cập nhật đơn');
  return withJob(await supabase.rpc('advance_maintenance', { p_id: id, p_next: nextStage }).single());
};

export const cancelMaintenanceJob = async (id) => {
  if (!supabase) return unavailable('Bỏ đơn');
  return supabase.rpc('driver_cancel_maintenance', { p_id: id });
};

export const submitMaintenanceHandover = async (id, phase, paths, checklist) => {
  if (!supabase) return unavailable('Gửi ảnh bàn giao');
  return supabase.rpc('submit_maintenance_handover', {
    p_id: id,
    p_phase: phase,
    p_paths: paths,
    p_checklist: checklist,
  });
};

export const driverQuoteMaintenance = async (id, { transportFee, repairQuote, note }) => {
  if (!supabase) return unavailable('Gửi báo giá thương lượng');
  return withJob(
    await supabase
      .rpc('driver_quote_maintenance', {
        p_id: id,
        p_transport_fee: Number(transportFee || 0),
        p_repair_quote: Number(repairQuote || 0),
        p_note: note?.trim() || null,
      })
      .single(),
  );
};

// Theo dõi đơn đang làm (khách hủy, đổi bước từ nơi khác). Trả về hàm hủy đăng ký.
export const subscribeToMaintenance = (id, { onChange, onStatus }) => {
  if (!supabase || !id) return () => {};

  const channel = supabase
    .channel(`maintenance_${id}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'maintenance_appointments', filter: `id=eq.${id}` },
      (payload) => onChange?.(normalizeJob(payload.new)),
    )
    .subscribe((status) => onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
};
