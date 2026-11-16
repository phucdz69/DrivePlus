import { Navigate, Outlet } from 'react-router-dom'
import { useAdminSession } from '@/hooks/useAdminSession'

export function AdminGuard() {
  const { status } = useAdminSession()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <h3 className="text-base font-bold text-slate-900">Đang tải DrivePlus Admin...</h3>
          <p className="mt-1 text-xs text-slate-500">Đang đồng bộ quyền quản trị viên, vui lòng chờ trong giây lát.</p>
        </div>
      </div>
    )
  }

  // 'forbidden' hoặc 'signedOut' -> chuyển về /login
  if (status !== 'admin') {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
