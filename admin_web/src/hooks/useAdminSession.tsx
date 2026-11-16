import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { SUPABASE_UNAVAILABLE_MESSAGE, supabase } from '@/lib/supabase'
import { checkIsAdmin, getMyName, signOut } from '@/services/authService'

export type AdminStatus = 'loading' | 'signedOut' | 'forbidden' | 'admin'

type AdminSession = {
  status: AdminStatus
  adminName: string
  message: string
  logout: () => Promise<void>
}

const AdminSessionContext = createContext<AdminSession | null>(null)

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminStatus>(supabase ? 'loading' : 'signedOut')
  const [adminName, setAdminName] = useState('')
  const [message, setMessage] = useState(supabase ? '' : SUPABASE_UNAVAILABLE_MESSAGE)

  useEffect(() => {
    if (!supabase) return

    let cancelled = false

    const applySession = async (userId: string | null) => {
      try {
        if (!userId) {
          if (cancelled) return
          setAdminName('')
          setStatus('signedOut')
          return
        }

        const { data: isAdmin, error } = await checkIsAdmin()
        if (cancelled) return

        if (error || !isAdmin) {
          console.warn('Xác thực quyền Admin thất bại:', error || 'Tài khoản không mang role admin')
          setMessage('Tài khoản không có quyền quản trị.')
          setStatus('forbidden')
          await signOut()
          return
        }

        setMessage('')
        const name = await getMyName(userId)
        if (cancelled) return
        setAdminName(name || 'Admin')
        setStatus('admin')
      } catch (err: any) {
        console.error('Lỗi trong quá trình kiểm tra quyền quản trị:', err)
        if (!cancelled) {
          setMessage('Lỗi kết nối xác thực: ' + (err?.message || 'Không xác định'))
          setStatus('forbidden')
        }
      }
    }

    // 1. Kiểm tra session hiện có ngay lập tức khi khởi tạo
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!cancelled) {
          void applySession(session?.user?.id ?? null)
        }
      })
      .catch((err) => {
        console.error('Lỗi getSession:', err)
        if (!cancelled) setStatus('signedOut')
      })

    // 2. Lắng nghe sự kiện đăng nhập / đăng xuất
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return
      setTimeout(() => {
        void applySession(session?.user?.id ?? null)
      }, 0)
    })

    // 3. Safety timeout: Không bao giờ để treo màn hình loading quá 4 giây
    const safetyTimer = setTimeout(() => {
      if (!cancelled && status === 'loading' && supabase) {
        console.warn('Thời gian xác thực session quá lâu, tự động kiểm tra lại session.')
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (cancelled) return
          if (!session) {
            setStatus('signedOut')
          } else {
            void applySession(session.user.id)
          }
        })
      }
    }, 4000)

    return () => {
      cancelled = true
      clearTimeout(safetyTimer)
      sub.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AdminSession>(
    () => ({
      status,
      adminName,
      message,
      logout: async () => {
        await signOut()
        setMessage('')
        setStatus('signedOut')
        setAdminName('')
      },
    }),
    [status, adminName, message],
  )

  return <AdminSessionContext.Provider value={value}>{children}</AdminSessionContext.Provider>
}

export function useAdminSession(): AdminSession {
  const ctx = useContext(AdminSessionContext)
  if (!ctx) throw new Error('useAdminSession phải nằm trong AdminSessionProvider')
  return ctx
}
