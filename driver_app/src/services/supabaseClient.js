import 'react-native-url-polyfill/auto';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const missingSupabaseEnvMessage =
  'Supabase chưa được cấu hình. Tạo file .env với EXPO_PUBLIC_SUPABASE_URL và EXPO_PUBLIC_SUPABASE_ANON_KEY, rồi chạy npx expo start -c.';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const getSupabaseUnavailableError = (operation = 'Thao tác') =>
  new Error(`${operation} cần Supabase. ${missingSupabaseEnvMessage}`);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

if (!isSupabaseConfigured) {
  console.warn(missingSupabaseEnvMessage);
} else {
  // Chỉ tự refresh token khi app đang mở
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

// Giữ lại để code cũ của driver_app chưa chuyển sang `supabase` vẫn chạy.
export function getSupabaseClient() {
  if (!supabase) throw getSupabaseUnavailableError('Kết nối');
  return supabase;
}
