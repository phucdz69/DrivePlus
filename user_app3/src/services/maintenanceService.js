import { supabase } from './supabaseClient';

// Tạo lịch bảo dưỡng (user_id và status do database tự xử lý theo RLS)
export const createMaintenanceAppointment = (appointment) =>
  supabase
    .from('maintenance_appointments')
    .insert({
      payment_method: 'cash',
      ...appointment,
    })
    .select()
    .single();

// Lấy các yêu cầu bảo dưỡng của người đang đăng nhập (RLS tự lọc theo user)
export const getMyMaintenanceAppointments = () =>
  supabase
    .from('maintenance_appointments')
    .select('*')
    .order('created_at', { ascending: false });

// Hủy yêu cầu khi còn đang chờ hoặc đang chờ khách duyệt báo giá
export const cancelMaintenanceAppointment = (appointmentId) =>
  supabase
    .from('maintenance_appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointmentId)
    .in('status', ['pending', 'quoted'])
    .select()
    .single();

// Khách đồng ý báo giá của cơ sở
export const approveMaintenanceQuote = (appointmentId) =>
  supabase
    .from('maintenance_appointments')
    .update({
      status: 'confirmed',
      customer_approved_at: new Date().toISOString(),
    })
    .eq('id', appointmentId)
    .eq('status', 'quoted')
    .select()
    .single();
