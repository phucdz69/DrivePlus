type SupabaseLikeError = { code?: string; message?: string } | null | undefined

// Lỗi từ RPC admin_* (raise exception 'MÃ') và lỗi RLS (42501) → câu tiếng Việt.
const MESSAGES: Record<string, string> = {
  NOT_ADMIN: 'Phiên quản trị không hợp lệ.',
}

export const isForbiddenError = (error: SupabaseLikeError): boolean =>
  error?.code === '42501' || Boolean(error?.message?.includes('NOT_ADMIN'))

export function friendlyError(error: SupabaseLikeError): string {
  if (!error) return ''
  if (isForbiddenError(error)) return MESSAGES.NOT_ADMIN
  for (const [code, text] of Object.entries(MESSAGES)) {
    if (error.message?.includes(code)) return text
  }
  if (error.message?.toLowerCase().includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu không đúng.'
  }
  return 'Có lỗi xảy ra, vui lòng thử lại.'
}
