import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase, getSupabaseUnavailableError } from './supabaseClient';
import { ACTIVE_STATUSES } from '../constants/bookingStatus';

const BOOKING_COLUMNS =
  'id, user_id, driver_id, service_type, status, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, scheduled_at, car_type, note, payment_method, distance_km, estimated_price, details, stops, accepted_at, arrived_at, started_at, completed_at, created_at';

const unavailable = (operation) => ({ data: null, error: getSupabaseUnavailableError(operation) });

// Một shape duy nhất cho UI.
export const normalizeBooking = (row) => {
  if (!row) return null;
  return {
    ...row,
    details: row.details ?? {},
    stops: Array.isArray(row.stops) ? row.stops : [],
  };
};

const withBooking = (result) => ({ ...result, data: normalizeBooking(result.data) });

export const getMyActiveBooking = async () => {
  if (!supabase) return unavailable('Tải chuyến đang chạy');
  const result = await supabase
    .from('bookings')
    .select(BOOKING_COLUMNS)
    .in('status', ACTIVE_STATUSES)
    .order('accepted_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return withBooking(result);
};

// advance_booking kiểm tra bước hợp lệ và trạng thái hiện tại ở server (STATE_CONFLICT nếu lệch).
export const advanceBooking = async (bookingId, nextStatus) => {
  if (!supabase) return unavailable('Cập nhật chuyến');
  return withBooking(
    await supabase.rpc('advance_booking', { p_booking_id: bookingId, p_next_status: nextStatus }).single(),
  );
};

// Cập nhật tiến độ của từng điểm dừng: đến nơi ('arrive') hoặc hoàn thành trả/đón ('complete')
export const advanceBookingStop = async (bookingId, stopIndex, action) => {
  if (!supabase) return unavailable('Cập nhật điểm dừng');
  // 1. Thử gọi qua Supabase RPC advance_booking_stop nếu DB đã có function
  try {
    const rpcRes = await supabase.rpc('advance_booking_stop', {
      p_booking_id: bookingId,
      p_stop_index: stopIndex,
      p_action: action,
    });
    if (!rpcRes.error && rpcRes.data) {
      return withBooking(rpcRes);
    }
  } catch {
    // Nếu RPC chưa được nạp trong schema cache, tiếp tục qua backend fallback
  }

  // 2. Fallback: Gọi qua Backend API Node.js (cổng 4000)
  try {
    const { data: authData } = await supabase.auth.getSession();
    const token = authData?.session?.access_token;

    let apiUrl = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
    if (Platform.OS !== 'web' && (!process.env.EXPO_PUBLIC_API_URL || /localhost|127\.0\.0\.1/.test(apiUrl))) {
      const hostUri = Constants.expoConfig?.hostUri || Constants.manifest2?.extra?.expoGo?.debuggerHost;
      if (hostUri) {
        const hostIp = hostUri.split(':')[0];
        if (hostIp) apiUrl = `http://${hostIp}:4000`;
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(`${apiUrl}/bookings/${bookingId}/stop`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ stopIndex, action }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Lỗi cập nhật điểm dừng');
    return { data: normalizeBooking(json.data), error: null };
  } catch (err) {
    return { data: null, error: err };
  }
};

export const cancelByDriver = async (bookingId, reason) => {
  if (!supabase) return unavailable('Hủy chuyến');
  return supabase.rpc('driver_cancel_booking', { p_booking_id: bookingId, p_reason: reason });
};

export const getBookingContact = async (bookingId) => {
  if (!supabase) return unavailable('Tải thông tin khách');
  const { data, error } = await supabase.rpc('get_booking_contact', { p_booking_id: bookingId });
  return { data: data?.[0] ?? null, error };
};

export const submitHandover = async (bookingId, phase, paths, checklist) => {
  if (!supabase) return unavailable('Gửi ảnh bàn giao');
  return supabase.rpc('submit_handover', {
    p_booking_id: bookingId,
    p_phase: phase,
    p_paths: paths,
    p_checklist: checklist,
  });
};

export const getCompletedBookings = async () => {
  if (!supabase) return unavailable('Tải thu nhập');
  return supabase
    .from('bookings')
    .select('id, service_type, status, estimated_price, completed_at, updated_at, created_at')
    .eq('status', 'completed')
    .order('completed_at', { ascending: false });
};

// Theo dõi một chuyến đang chạy. Trả về hàm hủy đăng ký.
export const subscribeToBooking = (bookingId, { onChange, onStatus }) => {
  if (!supabase || !bookingId) return () => {};

  const channel = supabase
    .channel(`booking_${bookingId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` },
      (payload) => onChange?.(normalizeBooking(payload.new)),
    )
    .subscribe((status) => onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
};
