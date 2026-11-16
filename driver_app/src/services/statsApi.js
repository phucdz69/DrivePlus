import { supabase, getSupabaseUnavailableError } from './supabaseClient';
import { getCompletedBookings } from './bookingApi';
import { listOpenMaintenance } from './maintenanceApi';

// Dữ liệu cho trang Điều phối. Mỗi phần lỗi riêng không làm hỏng các phần còn lại.
// Trả về { data: { completed, offers, openMaintenance }, error }.
export const getDashboardData = async () => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tải số liệu') };

  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const [completed, offers, open, privateOffers] = await Promise.all([
    getCompletedBookings(),
    supabase.from('booking_offers').select('status, created_at').gte('created_at', since),
    listOpenMaintenance(),
    supabase
      .from('booking_offers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .eq('is_private', true)
      .gt('expires_at', new Date().toISOString()),
  ]);

  return {
    data: {
      completed: completed.error ? [] : (completed.data ?? []),
      offers: offers.error ? [] : (offers.data ?? []),
      // Chưa chạy migration 014 thì RPC chưa có: coi như không có đơn.
      openMaintenance: open.error ? 0 : (open.data?.length ?? 0),
      // Chưa chạy migration 015 thì chưa có cột is_private: coi như không có yêu cầu riêng.
      pendingPrivate: privateOffers.error ? 0 : (privateOffers.count ?? 0),
    },
    error: completed.error && offers.error ? completed.error : null,
  };
};
