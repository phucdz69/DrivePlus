import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Mọi hàm trả về { data, error } và không throw (cùng quy ước với bookingService của user_app).

const getUid = async () => {
  if (!supabase) return { uid: null, error: getSupabaseUnavailableError('Đọc hồ sơ tài xế') };
  const { data, error } = await supabase.auth.getUser();
  return { uid: data?.user?.id ?? null, error };
};

const notSignedIn = (error) => ({ data: null, error: error ?? new Error('Chưa đăng nhập') });

const DRIVER_COLUMNS =
  'id, status, is_online, lat, lng, location_updated_at, national_id, vehicle_type, vehicle_plate, vehicle_make, vehicle_model, vehicle_seats, license_class';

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

// Cập nhật họ tên & số điện thoại trong bảng profiles (chung với user_app).
export const updateMyProfile = async ({ fullName, phone }) => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);
  const trimmedName = (fullName ?? '').trim();
  const trimmedPhone = (phone ?? '').trim();
  if (!trimmedName) return { data: null, error: new Error('Vui lòng nhập họ và tên.') };
  if (trimmedPhone && !/^0\d{9}$/.test(trimmedPhone)) {
    return { data: null, error: new Error('Số điện thoại phải gồm 10 số và bắt đầu bằng 0.') };
  }
  return supabase
    .from('profiles')
    .update({ full_name: trimmedName, phone: trimmedPhone || null })
    .eq('id', uid)
    .select('id, full_name, email, phone, role')
    .single();
};

// Cập nhật biển số, hãng/dòng xe, số chỗ và hạng GPLX (RPC từ migration 035).
export const updateMyDriverVehicle = async ({
  vehiclePlate,
  vehicleMake,
  vehicleModel,
  vehicleSeats,
  licenseClass,
}) => {
  const { uid, error } = await getUid();
  if (error || !uid) return notSignedIn(error);

  const parsedSeats = Number(vehicleSeats);
  const seats = Number.isInteger(parsedSeats) && parsedSeats >= 2 ? parsedSeats : null;
  const payload = {
    p_vehicle_plate: vehiclePlate?.trim().toUpperCase() || null,
    p_vehicle_make: vehicleMake?.trim() || null,
    p_vehicle_model: vehicleModel?.trim() || null,
    p_vehicle_seats: seats,
    p_license_class: licenseClass?.trim().toUpperCase() || null,
  };

  const res = await supabase.rpc('update_my_driver_vehicle', payload);
  if (!res.error) return res;

  const msg = res.error?.message?.toLowerCase() ?? '';
  if (msg.includes('update_my_driver_vehicle') && (msg.includes('schema cache') || msg.includes('could not find'))) {
    const fallback = await supabase
      .from('drivers')
      .update({
        vehicle_plate: payload.p_vehicle_plate,
        vehicle_make: payload.p_vehicle_make,
        vehicle_model: payload.p_vehicle_model,
        vehicle_seats: payload.p_vehicle_seats,
        license_class: payload.p_license_class,
      })
      .eq('id', uid)
      .select(DRIVER_COLUMNS)
      .single();
    if (!fallback.error) return fallback;
    return {
      data: null,
      error: new Error('Hãy chạy file 035_driver_profile_notifications_and_sync.sql trong Supabase để mở khóa sửa thông tin xe.'),
    };
  }
  return res;
};
