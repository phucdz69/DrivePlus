import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Theo dõi chuyến đang chạy. Mọi hàm trả về { data, error } và không throw.

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

// Một chuyến của chính khách (RLS tự lọc theo người dùng).
export const getMyBooking = async (bookingId) => {
  if (!supabase) return unavailable('Tải chuyến');
  return supabase.from('bookings').select('*').eq('id', bookingId).maybeSingle();
};

// Vị trí gần nhất của tài xế (RPC get_my_driver_location, migration 016): { lat, lng, heading, updated_at } | null.
// Đây là đường dự phòng luôn chạy được; đường nhanh hơn là Broadcast bên dưới.
export const getDriverLocation = async (bookingId) => {
  if (!supabase) return unavailable('Tải vị trí tài xế');
  const { data, error } = await supabase.rpc('get_my_driver_location', { p_booking_id: bookingId });
  return { data: data?.[0] ?? null, error };
};

// Nhận vị trí tài xế gần như tức thì qua Broadcast `driver_tracking_<bookingId>` (event location_update).
// Kênh riêng tư, cần policy Realtime của migration 011; lỗi quyền thì không nhận được và màn hình dùng đường dự phòng.
// Trả về hàm hủy đăng ký.
export const subscribeToDriverLocation = (bookingId, onLocation) => {
  if (!supabase || !bookingId) return () => {};
  const channel = supabase
    .channel(`driver_tracking_${bookingId}`, { config: { private: true } })
    .on('broadcast', { event: 'location_update' }, ({ payload }) => {
      if (payload && typeof payload.lat === 'number' && typeof payload.lng === 'number') onLocation(payload);
    })
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
};

// Đổi trạng thái chuyến (tài xế đã đến, bắt đầu, hoàn thành, hủy) -> cập nhật màn hình ngay.
export const subscribeToBooking = (bookingId, onChange) => {
  if (!supabase || !bookingId) return () => {};
  const channel = supabase
    .channel(`trip_${bookingId}_${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` },
      (payload) => onChange(payload.new)
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
};
