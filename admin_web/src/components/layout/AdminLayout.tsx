import { useState } from 'react'
import { IoLogOutOutline, IoMenu } from 'react-icons/io5'
import { Outlet, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { NAV_ITEMS } from '@/constants/nav'
import { useAdminSession } from '@/hooks/useAdminSession'
import { SidebarNav } from './SidebarNav'

export function AdminLayout() {
  const { adminName, logout } = useAdminSession()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const title = NAV_ITEMS.find((item) => pathname.startsWith(item.to))?.label ?? 'DrivePlus Admin'

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-64 lg:block">
        <SidebarNav />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-64 border-sidebar-border bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Điều hướng quản trị</SheetDescription>
          <SidebarNav onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 bg-slate-800 px-4 text-white lg:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="text-white hover:bg-sidebar-border hover:text-white lg:hidden"
            onClick={() => setMenuOpen(true)}
            aria-label="Mở menu"
          >
            <IoMenu size={22} />
          </Button>
          <h1 className="text-xl font-bold">{title}</h1>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-slate-300 sm:inline">{adminName}</span>
            <Button
              variant="ghost"
              className="text-white hover:bg-sidebar-border hover:text-white"
              onClick={() => void logout()}
            >
              <IoLogOutOutline size={18} />
              Đăng xuất
            </Button>
          </div>
        </header>
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
