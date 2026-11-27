import { supabase } from './supabaseClient';

export const mapFavoriteDriverError = (error) => {
  const text = `${error?.message || ''} ${error?.details || ''}`;
  if (text.includes('DRIVER_CODE_NOT_FOUND')) {
    return 'Không tìm thấy mã tài xế này hoặc tài xế chưa được duyệt.';
  }
  if (text.includes('CANNOT_FAVORITE_SELF')) {
    return 'Không thể tự thêm chính tài khoản của bạn.';
  }
  if (text.includes('NOT_AUTHENTICATED')) {
    return 'Vui lòng đăng nhập để sử dụng tính năng tài xế yêu thích.';
  }
  return error?.message || 'Không thực hiện được, vui lòng thử lại.';
};

export const listFavoriteDrivers = async () => {
  if (!supabase) return { data: [], error: null };
  const { data, error } = await supabase.rpc('list_favorite_drivers');
  return { data: Array.isArray(data) ? data : [], error };
};

export const addFavoriteDriverByCode = async (rawCode) => {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { data: null, error: new Error('Vui lòng nhập mã tài xế (ví dụ: DP7K3M9Q).') };
  }
  if (!supabase) {
    return { data: null, error: new Error('Chưa kết nối Supabase.') };
  }
  const { data, error } = await supabase.rpc('add_favorite_driver', { p_code: code });
  if (error) {
    return { data: null, error: new Error(mapFavoriteDriverError(error)) };
  }
  return { data, error: null };
};

export const removeFavoriteDriver = async (driverId) => {
  if (!supabase || !driverId) return { error: null };
  const { error } = await supabase.from('favorite_drivers').delete().eq('driver_id', driverId);
  return { error };
};
