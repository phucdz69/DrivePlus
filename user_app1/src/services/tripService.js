import { supabase } from './supabaseClient';

// Lấy thông tin tài xế của một chuyến của mình (tên, xe, rating).
// Dùng hàm my_booking_driver phía server để không lộ bảng drivers cho khách.
// Trả về { data, error } theo quy ước services. Không có tài xế thì data = null.
export const getMyBookingDriver = (bookingId) =>
  supabase.rpc('my_booking_driver', { p_booking: bookingId }).maybeSingle();
