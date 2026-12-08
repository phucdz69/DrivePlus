import { supabase } from './supabaseClient';
import { request } from './apiClient';

/**
 * Lọc mảng stops chỉ giữ đúng 4 khóa { address, lat, lng, type }
 */
const sanitizeStops = (stops) => {
  if (!Array.isArray(stops)) return [];
  return stops
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      address: typeof s.address === 'string' ? s.address.trim() : '',
      lat: typeof s.lat === 'number' ? s.lat : Number(s.lat),
      lng: typeof s.lng === 'number' ? s.lng : Number(s.lng),
      type: s.type === 'pickup' ? 'pickup' : 'dropoff',
    }));
};

/**
 * Xây dựng payload { pickup, stops, dropoff } từ danh sách điểm đón và điểm đến.
 * - pickup: điểm đón đầu tiên (chính)
 * - stops: các điểm đón từ thứ 2 trở đi (gắn type 'pickup'), tiếp theo là các điểm đến trừ điểm cuối (gắn type 'dropoff')
 * - dropoff: điểm đến cuối cùng
 */
export const buildRoutePayload = (pickups, destinations) => {
  const pList = Array.isArray(pickups) ? pickups : [];
  const dList = Array.isArray(destinations) ? destinations : [];

  const mainPickup = pList[0] || null;
  const finalDropoff = dList.length > 0 ? dList[dList.length - 1] : null;

  const stops = [];
  // Các điểm đón từ thứ hai trở đi gắn type 'pickup'
  for (let i = 1; i < pList.length; i++) {
    const p = pList[i];
    if (p) {
      stops.push({
        address: typeof p.address === 'string' ? p.address.trim() : '',
        lat: typeof p.lat === 'number' ? p.lat : Number(p.lat),
        lng: typeof p.lng === 'number' ? p.lng : Number(p.lng),
        type: 'pickup',
      });
    }
  }

  // Các điểm đến trừ điểm cuối gắn type 'dropoff'
  for (let j = 0; j < dList.length - 1; j++) {
    const d = dList[j];
    if (d) {
      stops.push({
        address: typeof d.address === 'string' ? d.address.trim() : '',
        lat: typeof d.lat === 'number' ? d.lat : Number(d.lat),
        lng: typeof d.lng === 'number' ? d.lng : Number(d.lng),
        type: 'dropoff',
      });
    }
  }

  return {
    pickup: mainPickup,
    stops,
    dropoff: finalDropoff,
  };
};

/**
 * Lấy báo giá chuyến đi từ server backend (/bookings/quote).
 * Tự động xác thực qua token Supabase trong apiClient.
 *
 * @param {object} params
 * @param {{ lat: number, lng: number }} [params.pickup] Toạ độ điểm đón
 * @param {{ lat: number, lng: number }} [params.dropoff] Toạ độ điểm đến
 * @param {Array<{ address: string, lat: number, lng: number }>} [params.stops] Điểm dừng
 * @param {string} params.carType Loại xe ('4seats', '7seats'...)
 * @param {number} [params.distanceKm] Quãng đường km dự phòng
 * @returns {Promise<{ data: { distanceKm: number, durationMin: number|null, baseFare: number, multiplier: number, surgeNames: string[], fare: number, stopsCount: number, stopFeeTotal: number } | null, error: Error | null }>}
 */
export const getQuote = ({ pickup, dropoff, stops, carType, distanceKm }) =>
  request('/bookings/quote', {
    method: 'POST',
    body: JSON.stringify({
      pickup,
      dropoff,
      stops: sanitizeStops(stops),
      carType,
      vehicleType: carType,
      distanceKm,
    }),
  });

/**
 * Lấy báo giá thuê tài xế theo giờ + quãng đường từ server backend (/bookings/quote-hire).
 *
 * @param {object} params
 * @param {number} params.hours Số giờ thuê (bội số 0.5, tối thiểu 0.5 giờ)
 * @param {string} [params.startAt] Thời điểm bắt đầu thuê (ISO string)
 * @param {{ lat: number, lng: number }|null} [params.pickup] Toạ độ điểm đón
 * @param {{ lat: number, lng: number }|null} [params.dropoff] Toạ độ điểm đến
 * @param {number|null} [params.distanceKm] Quãng đường km dự phòng
 * @returns {Promise<{ data: { hours: number, distanceKm: number|null, timeFare: number, distanceFloor: number, baseFare: number, multiplier: number, surgeNames: string[], fare: number } | null, error: Error | null }>}
 */
export const getHireQuote = ({ hours, startAt, pickup, dropoff, distanceKm, hireMode = 'hourly' }) =>
  request('/bookings/quote-hire', {
    method: 'POST',
    body: JSON.stringify({
      hours,
      startAt,
      hireMode,
      ...(pickup ? { pickup } : {}),
      ...(dropoff ? { dropoff } : {}),
      ...(typeof distanceKm === 'number' && !isNaN(distanceKm) ? { distanceKm } : {}),
    }),
  });

/**
 * Định dạng lại câu thông báo lỗi từ server:
 * Đổi số tiền phân cách hàng nghìn bằng dấu phẩy (vd: 500,000đ) sang dấu chấm (500.000đ).
 *
 * @param {string} msg
 * @returns {string}
 */
export const formatErrorMessage = (msg) => {
  if (!msg || typeof msg !== 'string') {
    return 'Không đặt được chuyến, vui lòng thử lại';
  }
  return msg.replace(/(\d{1,3}(?:,\d{3})+)(đ)?/g, (_match, digits, currency) => {
    return digits.replace(/,/g, '.') + (currency || '');
  });
};

/**
 * Tạo một chuyến đặt xe mới thông qua API backend POST /bookings.
 * Server sẽ tự động tính giá và quãng đường, kiểm tra số dư ví và lưu chuyến đi.
 * Bỏ qua/loại bỏ mọi trường bị cấm gửi từ client (estimated_price, distance_km, status, user_id, driver_id, customer_id).
 *
 * @param {object} booking
 * @returns {Promise<{ data: any, error: Error | null }>}
 */
export const createBooking = async (booking) => {
  const {
    estimated_price: _p,
    distance_km: _d,
    status: _s,
    user_id: _u,
    driver_id: _dr,
    customer_id: _c,
    stops,
    ...cleanPayload
  } = booking || {};

  const payload = {
    ...cleanPayload,
    stops: sanitizeStops(stops),
  };

  return request('/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

// Lấy các chuyến của người đang đăng nhập, mới nhất trước
// (RLS đã tự lọc theo user, không cần thêm điều kiện)
export const getMyBookings = () =>
  supabase
    .from('bookings')
    .select('id, driver_id, service_type, status, pickup_address, dropoff_address, scheduled_at, car_type, estimated_price, stops, created_at')
    .order('created_at', { ascending: false });

/**
 * Đọc thông tin tóm tắt chuyến đi của chính khách hàng.
 * Chỉ đọc các cột cơ bản cần thiết cho polling và theo dõi.
 *
 * @param {string} bookingId
 * @returns {Promise<{ data: any, error: Error | null }>}
 */
export const getBookingBrief = async (bookingId) => {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, status, driver_id, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, pickup_address, dropoff_address, estimated_price, stops, created_at')
    .eq('id', bookingId)
    .maybeSingle();

  return { data, error };
};

/**
 * Xem trước phí hủy chuyến (gọi hàm RPC cancel_fee_preview).
 * Trả về jsonb { fee, free, reason_code, free_until }.
 *
 * @param {string} bookingId
 * @returns {Promise<{ data: any, error: Error | null }>}
 */
export const getCancelFeePreview = async (bookingId) => {
  const { data, error } = await supabase.rpc('cancel_fee_preview', {
    p_booking: bookingId,
  });

  return { data, error };
};

// Cờ module-level ghi nhận các chuyến do chính khách hàng tự hủy trong phiên app.
// Tồn tại độc lập với re-render hoặc unmount của các component.
const userCancelledBookingIds = new Set();

export const markBookingCancelledByUser = (bookingId) => {
  if (bookingId) userCancelledBookingIds.add(String(bookingId));
};

export const unmarkBookingCancelledByUser = (bookingId) => {
  if (bookingId) userCancelledBookingIds.delete(String(bookingId));
};

export const isBookingCancelledByUser = (bookingId) => {
  return bookingId ? userCancelledBookingIds.has(String(bookingId)) : false;
};

export const clearBookingCancelledByUser = (bookingId) => {
  if (bookingId) userCancelledBookingIds.delete(String(bookingId));
};

/**
 * Khách hàng thực hiện hủy chuyến có lý do (gọi hàm RPC cancel_booking_by_customer).
 * Trả về jsonb { ok, status, fee, fee_paid }.
 *
 * @param {string} bookingId
 * @param {string} reason Mã lý do ('changed_mind', 'driver_too_far', ...)
 * @param {string} [note] Ghi chú thêm
 * @returns {Promise<{ data: any, error: Error | null }>}
 */
export const cancelBookingWithReason = async (bookingId, reason, note = null) => {
  markBookingCancelledByUser(bookingId);
  const { data, error } = await supabase.rpc('cancel_booking_by_customer', {
    p_booking: bookingId,
    p_reason: reason,
    p_note: note,
  });

  if (error) {
    unmarkBookingCancelledByUser(bookingId);
  }

  return { data, error };
};

/**
 * Khách hàng lấy thông tin và vị trí GPS của tài xế đang thực hiện chuyến (gọi hàm RPC my_trip_driver).
 * Trả về mảng 0 hoặc 1 dòng (chỉ có khi status in ('accepted', 'arrived', 'in_progress')).
 *
 * @param {string} bookingId
 * @returns {Promise<{ data: any[] | null, error: Error | null }>}
 */
export const getTripDriver = async (bookingId) => {
  const { data, error } = await supabase.rpc('my_trip_driver', {
    p_booking: bookingId,
  });

  return { data, error };
};

/**
 * Chuyển lỗi từ server hoặc RPC sang câu thông báo tiếng Việt thân thiện với người dùng.
 *
 * @param {any} error
 * @returns {string}
 */
export const mapCancelErrorMessage = (error) => {
  if (!error) return '';
  const text = `${error.details || ''} ${error.message || ''}`.toLowerCase();
  if (text.includes('already_cancelled')) {
    return 'Chuyến này đã được hủy trước đó.';
  }
  if (text.includes('cannot_cancel_in_progress')) {
    return 'Chuyến đang diễn ra, không thể hủy.';
  }
  if (text.includes('already_completed') || text.includes('cannot_cancel_completed')) {
    return 'Chuyến đã hoàn thành.';
  }
  if (text.includes('permission_denied') || text.includes('không có quyền')) {
    return 'Bạn không có quyền với chuyến này.';
  }
  if (text.includes('invalid_reason')) {
    return 'Lý do hủy không hợp lệ.';
  }
  return 'Không thực hiện được, vui lòng thử lại.';
};
