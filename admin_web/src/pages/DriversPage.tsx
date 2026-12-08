import React, { useEffect, useState } from 'react'
import {
  getAutoApprove,
  getPendingDriversCount,
  listDrivers,
  setAutoApprove,
  setDriverStatus,
  subscribeToDrivers,
  type DriverRow,
} from '@/services/driverAdminService'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DriverDetailDrawer } from '@/components/drivers/DriverDetailDrawer'
import { formatDateTime } from '@/lib/format'
import { toast } from 'sonner'
import {
  IoSearch,
  IoCheckmarkCircle,
  IoBan,
  IoReloadOutline,
  IoStar,
  IoEyeOutline,
  IoPersonAddOutline,
} from 'react-icons/io5'

export default function DriversPage() {
  const [drivers, setDrivers] = useState<DriverRow[]>([])
  const [activeTab, setActiveTab] = useState<'pending' | 'approved' | 'suspended' | 'all'>('pending')
  const [search, setSearch] = useState<string>('')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [pendingCount, setPendingCount] = useState<number>(0)
  const [autoApprove, setAutoApproveState] = useState<boolean>(false)
  const [togglingAuto, setTogglingAuto] = useState<boolean>(false)
  const [selectedDriver, setSelectedDriver] = useState<DriverRow | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false)

  const fetchDrivers = async () => {
    setIsLoading(true)
    const [{ data, error }, pCount, autoVal] = await Promise.all([
      listDrivers({ status: activeTab, search }),
      getPendingDriversCount(),
      getAutoApprove(),
    ])
    setIsLoading(false)
    setPendingCount(pCount)
    setAutoApproveState(autoVal)

    if (error) {
      toast.error('Lỗi tải danh sách tài xế: ' + error.message)
    } else {
      setDrivers(data || [])
    }
  }

  // Tải danh sách khi đổi tab hoặc tìm kiếm
  useEffect(() => {
    fetchDrivers()
  }, [activeTab])

  // Lắng nghe thay đổi Realtime từ database
  useEffect(() => {
    const unsub = subscribeToDrivers(() => {
      fetchDrivers()
    })
    return () => unsub()
  }, [activeTab, search])

  const handleToggleAutoApprove = async () => {
    setTogglingAuto(true)
    const next = !autoApprove
    const { data, error } = await setAutoApprove(next)
    setTogglingAuto(false)
    if (error) {
      toast.error('Không đổi được chế độ duyệt: ' + error.message)
      return
    }
    setAutoApproveState(Boolean(data))
    toast.success(
      data
        ? 'Đã bật Tự động duyệt tài xế mới (chế độ demo).'
        : 'Đã chuyển sang Duyệt thủ công: tài xế mới sẽ vào mục Chờ duyệt.'
    )
  }

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    fetchDrivers()
  }

  const handleQuickApprove = async (driver: DriverRow) => {
    const { error } = await setDriverStatus(driver.id, 'approved')
    if (error) {
      toast.error('Duyệt thất bại: ' + error.message)
    } else {
      toast.success(`Đã duyệt tài xế ${driver.full_name}!`)
      fetchDrivers()
    }
  }

  const handleQuickSuspend = async (driver: DriverRow) => {
    const { error } = await setDriverStatus(driver.id, 'suspended', 'Admin khóa nhanh')
    if (error) {
      toast.error('Khóa thất bại: ' + error.message)
    } else {
      toast.success(`Đã khóa tài xế ${driver.full_name}.`)
      fetchDrivers()
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Quản Lý & Duyệt Tài Xế</h1>
          <p className="text-sm text-slate-500 mt-1">
            Phê duyệt tài xế mới đăng ký từ Driver App, kiểm tra bằng lái và quản lý quyền hoạt động.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={togglingAuto}
            onClick={handleToggleAutoApprove}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition shadow-xs ${
              autoApprove
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
            }`}
            title="Chuyển đổi giữa duyệt thủ công (vào mục Chờ duyệt) và tự động duyệt khi đăng ký"
          >
            <span className={`w-2 h-2 rounded-full ${autoApprove ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            {autoApprove ? 'Tự động duyệt: BẬT' : 'Duyệt thủ công: BẬT'}
          </button>

          <button
            onClick={fetchDrivers}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-xs transition"
          >
            <IoReloadOutline className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
        {/* Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            onClick={() => setActiveTab('pending')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'pending'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <IoPersonAddOutline className="w-4 h-4" />
            Chờ duyệt
            {pendingCount > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                activeTab === 'pending' ? 'bg-white text-amber-700' : 'bg-amber-100 text-amber-800'
              }`}>
                {pendingCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('approved')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'approved'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Đang hoạt động
          </button>

          <button
            onClick={() => setActiveTab('suspended')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'suspended'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Đã khóa
          </button>

          <button
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'all'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tất cả
          </button>
        </div>

        {/* Search */}
        <form onSubmit={handleSearchSubmit} className="relative sm:w-72">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên, SĐT, biển số, mã..."
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition"
          />
          <IoSearch className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        </form>
      </div>

      {/* Driver Data Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 uppercase font-bold text-[11px] tracking-wider">
                <th className="py-3.5 px-4">Tài xế</th>
                <th className="py-3.5 px-4">Số điện thoại</th>
                <th className="py-3.5 px-4">Xe & Biển số</th>
                <th className="py-3.5 px-4">GPLX</th>
                <th className="py-3.5 px-4">Online</th>
                <th className="py-3.5 px-4">Đánh giá</th>
                <th className="py-3.5 px-4">Trạng thái</th>
                <th className="py-3.5 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {drivers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 text-sm">
                    {isLoading ? 'Đang tải danh sách tài xế...' : 'Không có tài xế nào trong mục này.'}
                  </td>
                </tr>
              ) : (
                drivers.map((d) => (
                  <tr
                    key={d.id}
                    className="hover:bg-blue-50/40 transition group cursor-pointer"
                    onClick={() => {
                      setSelectedDriver(d)
                      setIsDrawerOpen(true)
                    }}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                          {d.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 group-hover:text-blue-600 transition">
                            {d.full_name}
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {d.driver_code || 'ID: ' + d.id.slice(0, 6)} • {formatDateTime(d.created_at)}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono font-medium text-slate-700">
                      {d.phone || '---'}
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 inline-block mr-1.5">
                        {d.vehicle_plate || '---'}
                      </span>
                      <span className="text-slate-600">
                        {d.vehicle_make} {d.vehicle_model} ({d.vehicle_seats}c)
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded mr-1">
                        {d.license_class || 'B2'}
                      </span>
                      <span className="font-mono text-slate-600">{d.license_number || '---'}</span>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          d.is_online ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'text-slate-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                            d.is_online ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        {d.is_online ? 'Online' : 'Off'}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-flex items-center text-amber-600 font-bold">
                        <IoStar className="w-3.5 h-3.5 mr-0.5 text-amber-500" />
                        {d.rating || 4.5}
                      </span>
                      <span className="text-[11px] text-slate-400 ml-1">({d.completed_trips || 0})</span>
                    </td>

                    <td className="py-3 px-4">
                      <StatusBadge status={d.status} type="driver" />
                    </td>

                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        {d.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleQuickApprove(d)}
                            className="px-2.5 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition flex items-center gap-1"
                            title="Duyệt tài xế"
                          >
                            <IoCheckmarkCircle className="w-3.5 h-3.5" />
                            Duyệt
                          </button>
                        )}

                        {d.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleQuickSuspend(d)}
                            className="px-2.5 py-1 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg border border-red-200 transition flex items-center gap-1"
                            title="Khóa tài khoản"
                          >
                            <IoBan className="w-3.5 h-3.5" />
                            Khóa
                          </button>
                        )}

                        {d.status === 'suspended' && (
                          <button
                            type="button"
                            onClick={() => handleQuickApprove(d)}
                            className="px-2.5 py-1 text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition flex items-center gap-1"
                            title="Mở khóa tài khoản"
                          >
                            <IoCheckmarkCircle className="w-3.5 h-3.5" />
                            Mở khóa
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDriver(d)
                            setIsDrawerOpen(true)
                          }}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition"
                          title="Xem chi tiết"
                        >
                          <IoEyeOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Driver Detail Drawer */}
      <DriverDetailDrawer
        driver={selectedDriver}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onStatusUpdated={fetchDrivers}
      />
    </div>
  )
}
