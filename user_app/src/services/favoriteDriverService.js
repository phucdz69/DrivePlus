import { supabase, getSupabaseUnavailableError } from './supabaseClient';

// Tài xế yêu thích và mã tài xế (migration 015). Mọi hàm trả về { data, error } và không throw.

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

const MESSAGES = {
  DRIVER_CODE_NOT_FOUND: 'Không tìm thấy tài xế với mã này. Hãy kiểm tra lại mã.',
  CANNOT_FAVORITE_SELF: 'Bạn không thể thêm chính mình làm tài xế yêu thích.',
  PREFERRED_DRIVER_NOT_FAVORITE: 'Hãy lưu tài xế vào danh sách yêu thích trước khi đặt riêng.',
  STATE_CONFLICT: 'Yêu cầu đã thay đổi, vui lòng tải lại.',
};

// Đổi lỗi từ server sang câu tiếng Việt thân thiện; không khớp thì trả về thông báo gốc.
export const getFavoriteErrorMessage = (error) => {
  const text = String(error?.message ?? '');
  const code = Object.keys(MESSAGES).find((key) => text.includes(key));
  if (code) return MESSAGES[code];
  if (text.includes('lookup_driver_by_code') || text.includes('list_favorite_drivers') || text.includes('schema cache')) {
    return 'Máy chủ chưa có chức năng tài xế yêu thích. Hãy chạy file 015_favorite_drivers.sql trong Supabase.';
  }
  return text || 'Đã có lỗi xảy ra. Vui lòng thử lại.';
};

// Thẻ tài xế theo mã. data = null nếu không có tài xế nào (hoặc tài xế chưa được duyệt).
export const lookupDriverByCode = async (code) => {
  if (!supabase) return unavailable('Tìm tài xế');
  const { data, error } = await supabase.rpc('lookup_driver_by_code', { p_code: code });
  if (error) return { data: null, error };
  return { data: data && data.driver_id ? data : null, error: null };
};

export const addFavoriteDriver = async (code) => {
  if (!supabase) return unavailable('Lưu tài xế yêu thích');
  return supabase.rpc('add_favorite_driver', { p_code: code });
};

export const listFavoriteDrivers = async () => {
  if (!supabase) return unavailable('Tải tài xế yêu thích');
  const { data, error } = await supabase.rpc('list_favorite_drivers');
  return { data: (data ?? []).filter((card) => card?.driver_id), error };
};

export const removeFavoriteDriver = async (driverId) => {
  if (!supabase) return unavailable('Xóa tài xế yêu thích');
  return supabase.from('favorite_drivers').delete().eq('driver_id', driverId);
};
