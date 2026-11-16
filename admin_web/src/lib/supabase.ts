import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anonKey)

export const SUPABASE_UNAVAILABLE_MESSAGE =
  'Chưa cấu hình Supabase. Hãy điền VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong admin_web/.env.local.'

// Chỉ dùng anon key. Quyền admin do DB quyết định (is_admin() + RLS + RPC admin_*), không bao giờ đưa service role vào trình duyệt.
export const supabase = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null

export const getSupabase = () => {
  if (!supabase) throw new Error(SUPABASE_UNAVAILABLE_MESSAGE)
  return supabase
}
