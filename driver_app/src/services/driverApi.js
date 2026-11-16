import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Mọi hàm trả về { data, error } và không throw (cùng quy ước với bookingService của user_app).

const getUid = async () => {
  if (!supabase) return { uid: null, error: getSupabaseUnavailableError('Đọc hồ sơ tài xế') };
  const { data, error } = await supabase.auth.getUser();
  return { uid: data?.user?.id ?? null, error };
};

const notSignedIn = (error) => ({ data: null, error: error ?? new Error('Chưa đăng nhập') });

const DRIVER_COLUMNS =
  'id, status, is_online, lat, lng, national_id, vehicle_type, vehicle_plate, vehicle_make, vehicle_model, vehicle_seats';

export const getDriverProfile = async () => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  return supabase.from('drivers').select(DRIVER_COLUMNS).eq('id', uid).maybeSingle();
};

// Chỉ cột is_online, lat, lng được phép cập nhật; location_updated_at do trigger tự đặt.
export const setOnline = async (isOnline, coords) => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);

  const patch = { is_online: isOnline };
  if (coords) {
    patch.lat = coords.latitude;
    patch.lng = coords.longitude;
  }
  return supabase.from('drivers').update(patch).eq('id', uid).select(DRIVER_COLUMNS).single();
};

// Điểm đánh giá trung bình 10 chuyến gần nhất (mặc định 4,5 giống công thức điều phối).
export const getMyAverageRating = async () => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);

  const { data, error: queryError } = await supabase
    .from('booking_ratings')
    .select('rating')
    .eq('driver_id', uid)
    .order('created_at', { ascending: false })
    .limit(10);
  if (queryError) return { data: null, error: queryError };
  if (!data?.length) return { data: 4.5, error: null };
  const avg = data.reduce((sum, row) => sum + row.rating, 0) / data.length;
  return { data: Math.round(avg * 10) / 10, error: null };
};

// Họ tên, SĐT từ profiles (nguồn chung với user_app).
export const getMyProfile = async () => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  return supabase.from('profiles').select('id, full_name, email, phone, role').eq('id', uid).maybeSingle();
};

// Mã tài xế để khách nhập khi đặt xe riêng (drivers.driver_code, migration 015).
export const getDriverCode = async () => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  return supabase.from('drivers').select('driver_code').eq('id', uid).maybeSingle();
};

// Dịch vụ tài xế đang nhận (drivers.active_services, migration 014). Đọc riêng để app vẫn chạy nếu chưa có cột này.
export const getActiveServices = async () => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  return supabase.from('drivers').select('active_services').eq('id', uid).maybeSingle();
};

// Bật/tắt các dịch vụ tài xế muốn nhận. Server kiểm tra giá trị hợp lệ.
export const setActiveServices = async (services) => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  return supabase.from('drivers').update({ active_services: services }).eq('id', uid).select('active_services').single();
};
