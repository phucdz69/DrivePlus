import { supabase } from './supabaseClient';
import { CENTERS } from '../data/maintenanceData';

// Lấy danh sách cơ sở bảo dưỡng & đăng kiểm từ Supabase (fallback sang dữ liệu mẫu nếu DB chưa có bảng)
export const getMaintenanceCenters = async () => {
  try {
    const { data, error } = await supabase
      .from('maintenance_centers')
      .select('id, name, address, city, service_scope, latitude, longitude, rating, is_propose')
      .eq('is_active', true);

    if (!error && Array.isArray(data) && data.length > 0) {
      return {
        data: data.map((c) => ({
          ...c,
          service_scope: Array.isArray(c.service_scope) ? c.service_scope : ['periodic', 'inspection'],
          isPropose: Boolean(c.is_propose),
        })),
        error: null,
      };
    }
  } catch {
    // Fallback xuống CENTERS bên dưới
  }
  return { data: CENTERS, error: null };
};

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

// Khách đồng ý giá thương lượng & chọn phương thức thanh toán ('cash' hoặc 'wallet')
export const approveMaintenanceQuote = async (appointmentId, paymentMethod = 'cash') => {
  const rpcRes = await supabase
    .rpc('customer_approve_maintenance_quote', {
      p_id: appointmentId,
      p_payment_method: paymentMethod,
    })
    .single();

  if (!rpcRes.error) return rpcRes;

  const msg = String(rpcRes.error.message || '').toLowerCase();
  if (!msg.includes('customer_approve_maintenance_quote') && !msg.includes('schema cache')) {
    return rpcRes;
  }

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
