import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Mọi hàm trả về { data, error } và không throw (cùng quy ước với authService của user_app).

export const DRIVER_VEHICLE_TYPES = [
  { value: 'motorbike', label: 'Xe máy', icon: 'bicycle' },
  { value: 'car_4', label: 'Ô tô 4 chỗ', icon: 'car' },
  { value: 'car_7', label: 'Ô tô 7 chỗ', icon: 'car-sport' },
];

// Tạo hồ sơ tài xế cho tài khoản đang đăng nhập (RPC register_driver, migration 009).
// Trả về trạng thái hồ sơ: 'pending' (chờ duyệt) hoặc 'approved'.
export const registerDriverProfile = async ({ nationalId, vehicleType }) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Tạo hồ sơ tài xế') };
  return supabase.rpc('register_driver', {
    p_national_id: nationalId.trim(),
    p_vehicle_type: vehicleType,
  });
};

// Đăng ký tài xế: tạo tài khoản như khách (thông tin lưu thêm trong user_metadata), rồi tạo hồ sơ tài xế.
export const signUpDriver = async ({ fullName, phone, email, password, nationalId, vehicleType }) => {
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
        requested_role: 'driver',
      },
    },
  });
  if (error) return { data: null, error };

  // Không có phiên (Supabase đang bật Confirm email): hồ sơ tài xế sẽ được tạo ở lần đăng nhập đầu tiên.
  if (!data.session) return { data: { ...data, status: 'unconfirmed' }, error: null };

  const profile = await registerDriverProfile({ nationalId, vehicleType });
  // Hồ sơ chờ duyệt nên không giữ phiên đăng nhập sau khi đăng ký.
  await supabase.auth.signOut();
  if (profile.error) return { data: null, error: profile.error };
  return { data: { ...data, status: profile.data }, error: null };
};

// Hồ sơ tài xế của người đang đăng nhập: null nếu tài khoản chưa có hồ sơ tài xế.
export const getMyDriverRecord = async (userId) => {
  if (!supabase) return { data: null, error: getSupabaseUnavailableError('Đọc hồ sơ tài xế') };
  return supabase.from('drivers').select('id, status').eq('id', userId).maybeSingle();
};
