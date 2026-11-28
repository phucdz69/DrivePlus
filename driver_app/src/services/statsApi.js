import { supabase, getSupabaseUnavailableError } from './supabaseClient';
import { getCompletedBookings } from './bookingApi';
import { getCompletedMaintenance, listOpenMaintenance } from './maintenanceApi';
import { SERVICE_LABEL } from '../constants/serviceLabels';

// Đọc trạng thái thanh toán từ bảng payments (nếu đã chạy migration 035). Lỗi RLS/chưa chạy SQL được bỏ qua an toàn.
const fetchPaymentsByRefIds = async (refIds) => {
  if (!supabase || !refIds?.length) return new Map();
  try {
    const { data, error } = await supabase
      .from('payments')
      .select('ref_id, ref_type, method, status, total_amount, driver_amount, paid_at')
      .in('ref_id', refIds);
    if (error || !data) return new Map();
    const map = new Map();
    data.forEach((p) => {
      map.set(`${p.ref_type}:${p.ref_id}`, p);
    });
    return map;
  } catch {
    return new Map();
  }
};

// Gộp thu nhập từ các chuyến đi (bookings) và đơn bảo dưỡng / đăng kiểm đã trả xe.
export const getCompletedEarnings = async () => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tải thu nhập') };

  const [bookingsRes, maintenanceRes] = await Promise.all([getCompletedBookings(), getCompletedMaintenance()]);
  if (bookingsRes.error && maintenanceRes.error) {
    return { data: [], error: bookingsRes.error };
  }

  const bookingRows = bookingsRes.error ? [] : (bookingsRes.data ?? []);
  const maintRows = maintenanceRes.error ? [] : (maintenanceRes.data ?? []);
  const allRefIds = [...bookingRows.map((b) => b.id), ...maintRows.map((m) => m.id)];
  const paymentMap = await fetchPaymentsByRefIds(allRefIds);

  const normalizedBookings = bookingRows.map((row) => {
    const payment = paymentMap.get(`booking:${row.id}`);
    const amount = Number(payment?.driver_amount ?? row.estimated_price ?? 0);
    return {
      id: `booking:${row.id}`,
      rawId: row.id,
      kind: 'booking',
      service_type: row.service_type,
      title: SERVICE_LABEL[row.service_type] ?? row.service_type,
      subtitle: row.payment_method === 'wallet' || payment?.method === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt',
      payment_status: payment?.status ?? null,
      amount,
      completed_at: row.completed_at || payment?.paid_at || row.updated_at || row.created_at,
    };
  });

  const normalizedMaint = maintRows.map((row) => {
    const payment = paymentMap.get(`maintenance:${row.id}`);
    const fallbackTotal = Number(row.total_amount ?? (Number(row.transport_fee || 0) + Number(row.repair_quote || 0)));
    const amount = Number(payment?.driver_amount ?? fallbackTotal);
    const vehicle = [row.vehicle_make, row.vehicle_name].filter(Boolean).join(' ');
    const methodLabel =
      payment?.method === 'wallet' || row.customer_approved_at ? 'Ví DrivePlus' : 'Chờ xác nhận thanh toán';
    return {
      id: `maintenance:${row.id}`,
      rawId: row.id,
      kind: 'maintenance',
      service_type: row.service_type,
      title: SERVICE_LABEL[row.service_type] ?? (row.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe'),
      subtitle: [vehicle || row.center_name, methodLabel].filter(Boolean).join(' • '),
      payment_status: payment?.status ?? null,
      amount,
      completed_at: row.delivered_at || payment?.paid_at || row.updated_at || row.created_at,
    };
  });

  const merged = [...normalizedBookings, ...normalizedMaint].sort(
    (a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime(),
  );
  return { data: merged, error: null };
};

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
