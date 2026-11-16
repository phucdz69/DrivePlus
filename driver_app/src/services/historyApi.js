import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Lịch sử làm việc của tài xế. Mọi hàm trả về { data, error } và không throw.

const TRIP_COLUMNS =
  'id, driver_id, service_type, status, car_type, pickup_address, dropoff_address, estimated_price, distance_km, payment_method, accepted_at, arrived_at, started_at, completed_at, created_at, updated_at';

// Chuyến đi đã kết thúc (hoàn thành hoặc khách hủy sau khi tài xế nhận), mới nhất trước.
// Dòng có driver_id = mình nhờ RLS (bookings_select_assigned_driver).
export const getDriverHistory = async () => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tải lịch sử') };

  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData?.session?.user?.id;
  if (!uid) return { data: null, error: new Error('Chưa đăng nhập') };

  const [trips, jobs, ratings] = await Promise.all([
    supabase
      .from('bookings')
      .select(TRIP_COLUMNS)
      .eq('driver_id', uid)
      .in('status', ['completed', 'cancelled'])
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('maintenance_appointments')
      .select('*')
      .eq('driver_id', uid)
      .or('driver_stage.eq.delivered,status.eq.cancelled,status.eq.completed')
      .order('updated_at', { ascending: false })
      .limit(50),
    supabase.from('booking_ratings').select('booking_id, rating, comment').eq('driver_id', uid),
  ]);

  if (trips.error) return { data: null, error: trips.error };
  // Chưa chạy migration 014 thì chưa có cột driver_id của đơn bảo dưỡng: bỏ qua phần này, không làm hỏng lịch sử chuyến.
  const jobRows = jobs.error ? [] : (jobs.data ?? []);
  const ratingByBooking = Object.fromEntries((ratings.data ?? []).map((r) => [r.booking_id, r]));

  return { data: { trips: trips.data ?? [], jobs: jobRows, ratings: ratingByBooking }, error: null };
};
