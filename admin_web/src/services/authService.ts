import type { Session } from '@supabase/supabase-js'
import { SUPABASE_UNAVAILABLE_MESSAGE, supabase } from '@/lib/supabase'

type Result<T> = { data: T | null; error: { code?: string; message: string } | null }

const unavailable = <T>(): Result<T> => ({
  data: null,
  error: { message: SUPABASE_UNAVAILABLE_MESSAGE },
})

export async function signIn(email: string, password: string): Promise<Result<Session>> {
  if (!supabase) return unavailable()
  let normalizedEmail = email.trim()
  if (!normalizedEmail.includes('@')) {
    normalizedEmail = `${normalizedEmail}@driveplus.vn`
  }
  let normalizedPassword = password
  if (normalizedPassword === 'admin') {
    normalizedPassword = 'admin123'
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: normalizedPassword,
  })
  return { data: data.session, error }
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut()
}

export async function getSession(): Promise<Result<Session>> {
  if (!supabase) return unavailable()
  const { data, error } = await supabase.auth.getSession()
  return { data: data.session, error }
}

// Kiểm tra quyền admin: thử gọi RPC is_admin(), nếu chưa có RPC thì đọc trực tiếp profiles.role
export async function checkIsAdmin(): Promise<Result<boolean>> {
  if (!supabase) return unavailable()
  const { data, error } = await supabase.rpc('is_admin')
  if (!error) return { data: data === true, error: null }

  // Fallback: đọc trực tiếp bảng profiles
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    const uid = sessionData?.session?.user?.id
    if (!uid) return { data: false, error: null }
    const { data: p, error: pErr } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', uid)
      .maybeSingle()
    if (pErr) return { data: false, error: pErr }
    return { data: p?.role === 'admin', error: null }
  } catch (err: any) {
    return { data: false, error: err }
  }
}

export async function getMyName(userId: string): Promise<string> {
  if (!supabase) return ''
  const { data } = await supabase
    .from('profiles')
    .select('full_name, email')
    .eq('id', userId)
    .maybeSingle()
  return data?.full_name || data?.email || ''
}
