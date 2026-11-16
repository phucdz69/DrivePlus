import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminGuard } from '@/components/layout/AdminGuard'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { Toaster } from '@/components/ui/sonner'
import { AdminSessionProvider } from '@/hooks/useAdminSession'
import LoginPage from '@/pages/LoginPage'
import DispatchPage from '@/pages/DispatchPage'
import DriversPage from '@/pages/DriversPage'
import MaintenancePage from '@/pages/MaintenancePage'
import HandoversPage from '@/pages/HandoversPage'

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AdminSessionProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AdminGuard />}>
              <Route element={<AdminLayout />}>
                <Route path="/dispatch" element={<DispatchPage />} />
                <Route path="/drivers" element={<DriversPage />} />
                <Route path="/maintenance" element={<MaintenancePage />} />
                <Route path="/handovers" element={<HandoversPage />} />
                <Route path="*" element={<Navigate to="/dispatch" replace />} />
              </Route>
            </Route>
          </Routes>
          <Toaster position="top-right" richColors />
        </AdminSessionProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
