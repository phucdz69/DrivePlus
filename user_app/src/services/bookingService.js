import { supabase, getSupabaseUnavailableError } from './supabaseClient';

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

// Tạo một chuyến đặt xe (user_id do Supabase tự điền theo người đang đăng nhập)
export const createBooking = async (booking) => {
  if (!supabase) return unavailable('Tạo chuyến');
  return supabase.from('bookings').insert(booking).select().single();
};

// Lấy các chuyến của người đang đăng nhập, mới nhất trước
// (RLS đã tự lọc theo user, không cần thêm điều kiện)
export const getMyBookings = async () => {
  if (!supabase) return unavailable('Lấy danh sách chuyến');
  return supabase
    .from('bookings')
    .select('*')
    .order('created_at', { ascending: false });
};

// Thông tin tài xế của một chuyến đã có người nhận (RPC get_my_booking_driver, migration 011).
// Trả về { data: { full_name, phone, vehicle_plate, vehicle_make, vehicle_model } | null, error }
export const getMyBookingDriver = async (bookingId) => {
  if (!supabase) return unavailable('Lấy thông tin tài xế');
  const { data, error } = await supabase.rpc('get_my_booking_driver', { p_booking_id: bookingId });
  return { data: data?.[0] ?? null, error };
};

// Nghe mọi thay đổi trên các chuyến của mình (RLS chỉ gửi các dòng của chính mình).
// Dùng để cập nhật Hoạt động ngay khi tài xế nhận/đến/hoàn thành. Trả về hàm hủy đăng ký.
export const subscribeToMyBookings = (onChange) => {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`my_bookings_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
};

// Lý do khách hủy chuyến (khớp check constraint ở migration 017)
export const CANCEL_REASONS = [
  { value: 'changed_mind', label: 'Tôi đổi ý, không cần đi nữa' },
  { value: 'wrong_address', label: 'Tôi nhập sai điểm đón/điểm đến' },
  { value: 'driver_too_far', label: 'Tài xế ở quá xa hoặc đến quá lâu' },
  { value: 'driver_asked_cancel', label: 'Tài xế yêu cầu tôi hủy' },
  { value: 'booked_by_mistake', label: 'Tôi đặt nhầm dịch vụ' },
  { value: 'other', label: 'Lý do khác' },
];

// Hủy chuyến có lý do (RPC customer_cancel_booking, migration 017).
// Chỉ hủy được khi chuyến còn pending/accepted/arrived; lý do 'other' bắt buộc có ghi chú.
export const cancelBooking = async (id, reason, note) => {
  if (!supabase) return unavailable('Hủy chuyến');
  return supabase.rpc('customer_cancel_booking', {
    p_booking_id: id,
    p_reason: reason,
    p_note: note?.trim() ? note.trim() : null,
  });
};

// Yêu cầu đặt riêng (migration 015): tài xế yêu thích từ chối hoặc không trả lời thì khách chọn một trong hai.
export const retryPrivateBooking = async (bookingId) => {
  if (!supabase) return unavailable('Gửi lại yêu cầu');
  return supabase.rpc('retry_private_booking', { p_booking_id: bookingId });
};

export const releasePrivateBooking = async (bookingId) => {
  if (!supabase) return unavailable('Tìm tài xế khác');
  return supabase.rpc('release_private_booking', { p_booking_id: bookingId });
};
