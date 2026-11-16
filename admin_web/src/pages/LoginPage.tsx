import { useState, type FormEvent } from 'react'
import { IoCarSport, IoLockClosedOutline, IoMailOutline } from 'react-icons/io5'
import { Navigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAdminSession } from '@/hooks/useAdminSession'
import { friendlyError } from '@/lib/errors'
import { signIn } from '@/services/authService'

// Style theo user_app/src/screens/LoginScreen.styles.js: card radius 24, input cao 50, nút #1D4ED8.
export default function LoginPage() {
  const { status, message } = useAdminSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (status === 'admin') return <Navigate to="/dispatch" replace />

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Vui lòng nhập email và mật khẩu.')
      return
    }
    setSubmitting(true)
    setError('')
    const { error: err } = await signIn(email.trim(), password)
    setSubmitting(false)
    // Thành công thì AdminSessionProvider tự kiểm tra quyền và chuyển trang.
    if (err) setError(friendlyError(err))
  }

  const shownError = error || message

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] p-4">
      <div className="w-full max-w-md rounded-[24px] border border-[#E5E7EB] bg-white p-6 shadow-auth-card">
        <div className="mb-5 flex flex-col items-center">
          <div className="mb-2.5 flex size-14 items-center justify-center rounded-2xl bg-blue-600">
            <IoCarSport size={28} color="#FFFFFF" />
          </div>
          <span className="text-[22px] font-bold text-blue-600">DrivePlus Admin</span>
        </div>
        <h2 className="mb-1.5 text-center text-xl font-bold text-[#1F2937]">Đăng nhập quản trị</h2>
        <p className="mb-6 text-center text-[13px] text-[#6B7280]">
          Chỉ dành cho tài khoản quản trị viên.
        </p>

        <form onSubmit={onSubmit} noValidate>
          <Label htmlFor="email" className="mb-2 text-[13px] font-semibold text-[#374151]">
            Tài khoản / Email
          </Label>
          <div className="mb-4 flex h-[50px] items-center rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-3.5">
            <IoMailOutline size={20} color="#9CA3AF" className="mr-2.5 shrink-0" />
            <Input
              id="email"
              type="text"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin hoặc admin@driveplus.vn"
              className="h-full border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
            />
          </div>

          <Label htmlFor="password" className="mb-2 text-[13px] font-semibold text-[#374151]">
            Mật khẩu
          </Label>
          <div className="mb-4 flex h-[50px] items-center rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-3.5">
            <IoLockClosedOutline size={20} color="#9CA3AF" className="mr-2.5 shrink-0" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="admin"
              className="h-full border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
            />
          </div>

          {shownError && (
            <p role="alert" className="mb-4 rounded-md bg-danger-bg px-3 py-2 text-[13px] text-danger">
              {shownError}
            </p>
          )}

          <Button
            type="submit"
            disabled={submitting || status === 'loading'}
            className="h-[50px] w-full rounded-md bg-blue-700 text-[15px] font-semibold text-white hover:bg-blue-700/90"
          >
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>
      </div>
    </div>
  )
}
