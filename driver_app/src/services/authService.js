import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Mọi hàm trả về { data, error } và không throw (cùng quy ước với authService của user_app).

export const DRIVER_VEHICLE_TYPES = [
  { value: 'motorbike', label: 'Xe máy', icon: 'bicycle' },
  { value: 'car_4', label: 'Ô tô 4 chỗ', icon: 'car' },
  { value: 'car_7', label: 'Ô tô 7 chỗ', icon: 'car-sport' },
];

// Cập nhật thông tin xe / GPLX sau khi tạo hồ sơ tài xế (graceful fallback nếu chưa chạy migration 035).
const saveInitialVehicleDetails = async ({ vehiclePlate, vehicleMake, vehicleModel, licenseClass }) => {
  if (!supabase) return;
  const plate = vehiclePlate?.trim().toUpperCase() || null;
  const make = vehicleMake?.trim() || null;
  const model = vehicleModel?.trim() || null;
  const license = licenseClass?.trim().toUpperCase() || null;
  if (!plate && !make && !model && !license) return;
  try {
    await supabase.rpc('update_my_driver_vehicle', {
      p_vehicle_plate: plate,
      p_vehicle_make: make,
      p_vehicle_model: model,
      p_vehicle_seats: null,
      p_license_class: license,
    });
  } catch {
    // Bỏ qua nếu server chưa chạy migration 035_driver_profile_notifications_and_sync.sql
  }
};

// Tạo hồ sơ tài xế cho tài khoản đang đăng nhập (RPC register_driver, migration 009).
// Trả về trạng thái hồ sơ: 'pending' (chờ duyệt) hoặc 'approved'.
export const registerDriverProfile = async ({
  nationalId,
  vehicleType,
  vehiclePlate,
  vehicleMake,
  vehicleModel,
  licenseClass,
}) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tạo hồ sơ tài xế') };
  const res = await supabase.rpc('register_driver', {
    p_national_id: nationalId.trim(),
    p_vehicle_type: vehicleType,
  });
  if (!res.error) {
    await saveInitialVehicleDetails({ vehiclePlate, vehicleMake, vehicleModel, licenseClass });
  }
  return res;
};

// Đăng ký tài xế: tạo tài khoản như khách (thông tin lưu thêm trong user_metadata), rồi tạo hồ sơ tài xế.
export const signUpDriver = async ({
  fullName,
  phone,
  email,
  password,
  nationalId,
  vehicleType,
  vehiclePlate,
  vehicleMake,
  vehicleModel,
  licenseClass,
}) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Đăng ký') };

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim(),
        phone: phone.trim(),
        national_id: nationalId.trim(),
        vehicle_type: vehicleType,
        vehicle_plate: vehiclePlate?.trim().toUpperCase() || null,
        vehicle_make: vehicleMake?.trim() || null,
        vehicle_model: vehicleModel?.trim() || null,
        license_class: licenseClass?.trim().toUpperCase() || null,
        requested_role: 'driver',
      },
    },
  });
  if (error) return { data: null, error };

  // Không có phiên (Supabase đang bật Confirm email): hồ sơ tài xế sẽ được tạo ở lần đăng nhập đầu tiên.
  if (!data.session) return { data: { ...data, status: 'unconfirmed' }, error: null };

  const profile = await registerDriverProfile({
    nationalId,
    vehicleType,
    vehiclePlate,
    vehicleMake,
    vehicleModel,
    licenseClass,
  });
  // Hồ sơ chờ duyệt nên không giữ phiên đăng nhập sau khi đăng ký.
  await supabase.auth.signOut();
  if (profile.error) return { data: null, error: profile.error };
  return { data: { ...data, status: profile.data }, error: null };
};

export const sendPasswordResetEmail = async (email) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Đặt lại mật khẩu') };
  return supabase.auth.resetPasswordForEmail(email.trim());
};

// Hồ sơ tài xế của người đang đăng nhập: null nếu tài khoản chưa có hồ sơ tài xế.
export const getMyDriverRecord = async (userId) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Đọc hồ sơ tài xế') };
  return supabase.from('drivers').select('id, status').eq('id', userId).maybeSingle();
};
