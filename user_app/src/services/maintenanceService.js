import { supabase, getSupabaseUnavailableError } from './supabaseClient';

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

// Tạo lịch bảo dưỡng (user_id và status do database tự xử lý theo RLS)
export const createMaintenanceAppointment = async (appointment) => {
  if (!supabase) return unavailable('Tạo lịch bảo dưỡng');
  return supabase.from('maintenance_appointments').insert(appointment).select().single();
};

// Lấy các yêu cầu bảo dưỡng của người đang đăng nhập (RLS tự lọc theo user)
export const getMyMaintenanceAppointments = async () => {
  if (!supabase) return unavailable('Lấy lịch bảo dưỡng');
  return supabase
    .from('maintenance_appointments')
    .select('*')
    .order('created_at', { ascending: false });
};

// Hủy yêu cầu khi còn đang chờ hoặc đang chờ khách duyệt báo giá
export const cancelMaintenanceAppointment = async (appointmentId) => {
  if (!supabase) return unavailable('Hủy lịch bảo dưỡng');
  return supabase
    .from('maintenance_appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointmentId)
    .in('status', ['pending', 'quoted'])
    .select()
    .single();
};

// Khách đồng ý báo giá của cơ sở
export const approveMaintenanceQuote = async (appointmentId) => {
  if (!supabase) return unavailable('Duyệt báo giá');
  return supabase
    .from('maintenance_appointments')
    .update({
      status: 'confirmed',
      customer_approved_at: new Date().toISOString(),
    })
    .eq('id', appointmentId)
    .eq('status', 'quoted')
    .select()
    .single();
};

// Thông tin tài xế của đơn bảo dưỡng/đăng kiểm đã có người nhận (RPC get_my_maintenance_driver, migration 014).
export const getMyMaintenanceDriver = async (appointmentId) => {
  if (!supabase) return unavailable('Lấy thông tin tài xế');
  const { data, error } = await supabase.rpc('get_my_maintenance_driver', { p_id: appointmentId });
  return { data: data?.[0] ?? null, error };
};

// Nghe thay đổi trên các yêu cầu bảo dưỡng của mình (RLS chỉ gửi các dòng của chính mình).
// Trả về hàm hủy đăng ký.
export const subscribeToMyMaintenance = (onChange) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`my_maintenance_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_appointments' }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
};
