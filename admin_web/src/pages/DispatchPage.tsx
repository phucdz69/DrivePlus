import React, { useEffect, useState, useMemo } from 'react'
import {
  listBookings,
  subscribeToBookings,
  getDriversInRadius,
  type BookingRow,
  type CandidateDriver,
} from '@/services/dispatchAdminService'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ServiceBadge } from '@/components/shared/ServiceBadge'
import { LiveDispatchMap } from '@/components/map/LiveDispatchMap'
import { ForceOfferModal } from '@/components/dispatch/ForceOfferModal'
import { BookingDetailDrawer } from '@/components/dispatch/BookingDetailDrawer'
import { formatPrice } from '@/lib/format'
import { toast } from 'sonner'
import {
  IoFlash,
  IoReloadOutline,
  IoSearch,
  IoMapOutline,
  IoListOutline,
  IoSpeedometerOutline,
  IoCarSport,
  IoTimeOutline,
  IoCheckmarkDoneCircle,
} from 'react-icons/io5'

export default function DispatchPage() {
  const [bookings, setBookings] = useState<BookingRow[]>([])
  const [onlineDrivers, setOnlineDrivers] = useState<CandidateDriver[]>([])
  const [selectedBooking, setSelectedBooking] = useState<BookingRow | null>(null)
  const [activeStatus, setActiveStatus] = useState<string>('all')
  const [activeService, setActiveService] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [viewMode, setViewMode] = useState<'split' | 'map' | 'table'>('split')

  // Modals & Drawers
  const [forceOfferBookingTarget, setForceOfferBookingTarget] = useState<BookingRow | null>(null)
  const [isForceModalOpen, setIsForceModalOpen] = useState<boolean>(false)
  const [drawerBooking, setDrawerBooking] = useState<BookingRow | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false)

  const fetchBookings = async () => {
    setIsLoading(true)
    const { data, error } = await listBookings({
      status: activeStatus,
      serviceType: activeService,
      search,
    })
    setIsLoading(false)

    if (error) {
      toast.error('Lỗi tải danh sách chuyến đi: ' + error.message)
    } else {
      setBookings(data || [])
      // Tự động chọn booking đầu tiên nếu chưa chọn
      if (!selectedBooking && data && data.length > 0) {
        setSelectedBooking(data[0])
      }
    }
  }

  // Tải danh sách tài xế online hiển thị lên bản đồ
  const fetchOnlineDrivers = async () => {
    const fakeBookingId = selectedBooking?.id || '00000000-0000-0000-0000-000000000000'
    const pickupCoord = selectedBooking?.pickup_lat && selectedBooking?.pickup_lng
      ? { lat: selectedBooking.pickup_lat, lng: selectedBooking.pickup_lng }
      : { lat: 21.028511, lng: 105.854444 }

    const { data } = await getDriversInRadius(fakeBookingId, 50, pickupCoord)
    setOnlineDrivers(data || [])
  }

  useEffect(() => {
    fetchBookings()
  }, [activeStatus, activeService])

  useEffect(() => {
    fetchOnlineDrivers()
    const timer = setInterval(() => {
      fetchOnlineDrivers()
    }, 30000)
    return () => clearInterval(timer)
  }, [selectedBooking])

  // Lắng nghe thay đổi Realtime từ Supabase
  useEffect(() => {
    const unsub = subscribeToBookings(() => {
      fetchBookings()
      fetchOnlineDrivers()
    })
    return () => unsub()
  }, [activeStatus, activeService, search])

  // Thống kê KPI nhanh
  const stats = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'pending').length
    const active = bookings.filter((b) => ['accepted', 'arrived', 'in_progress'].includes(b.status)).length
    const completed = bookings.filter((b) => b.status === 'completed').length
    return { pending, active, completed }
  }, [bookings])

  const handleOpenForceModal = (b: BookingRow, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setForceOfferBookingTarget(b)
    setIsForceModalOpen(true)
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Top Bar: Title & View Modes */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <IoSpeedometerOutline className="text-blue-600" />
            Trung Tâm Điều Phối & Giám Sát Hành Trình
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Giám sát lộ trình khách hàng và tài xế theo thời gian thực, hỗ trợ gắn cuốc thủ công theo bán kính.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* View switcher */}
          <div className="bg-white p-1 rounded-xl border border-slate-200 shadow-xs flex items-center gap-1">
            <button
              onClick={() => setViewMode('split')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'split' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Chia đôi
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'map' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <IoMapOutline className="w-3.5 h-3.5" />
              Bản đồ
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'table' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <IoListOutline className="w-3.5 h-3.5" />
              Bảng cuốc
            </button>
          </div>

          <button
            onClick={() => {
              fetchBookings()
              fetchOnlineDrivers()
            }}
            className="p-2 text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-xs transition"
            title="Làm mới"
          >
            <IoReloadOutline className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
            <IoTimeOutline className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Chờ tài xế</span>
            <span className="text-xl font-extrabold text-amber-600">{stats.pending}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
            <IoSpeedometerOutline className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Đang di chuyển</span>
            <span className="text-xl font-extrabold text-blue-600">{stats.active}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">
            <IoCarSport className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Tài xế Online</span>
            <span className="text-xl font-extrabold text-emerald-600">{onlineDrivers.length}</span>
            <span className="text-[10px] text-slate-400 block">Hoạt động ≤ 5 phút</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center font-bold">
            <IoCheckmarkDoneCircle className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Đã hoàn thành</span>
            <span className="text-xl font-extrabold text-slate-900">{stats.completed}</span>
          </div>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className={`grid gap-5 ${viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>
        {/* Bản đồ Live (chiếm 5/12 ở split mode hoặc full ở map mode) */}
        {(viewMode === 'split' || viewMode === 'map') && (
          <div className={`${viewMode === 'split' ? 'lg:col-span-5' : 'col-span-1'} space-y-3`}>
            <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs h-[480px] lg:h-[650px] flex flex-col">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <IoMapOutline className="text-blue-600 w-4 h-4" />
                  Bản đồ vệ tinh Goong Maps
                </span>
                {selectedBooking && (
                  <span className="text-slate-500 font-mono text-[11px]">
                    Đang xem: #{selectedBooking.id.slice(0, 8)}
                  </span>
                )}
              </div>

              <div className="flex-1 w-full relative">
                <LiveDispatchMap
                  selectedBooking={selectedBooking}
                  onlineDrivers={onlineDrivers}
                  className="h-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* Bảng danh sách cuốc xe (chiếm 7/12 ở split mode hoặc full ở table mode) */}
        {(viewMode === 'split' || viewMode === 'table') && (
          <div className={`${viewMode === 'split' ? 'lg:col-span-7' : 'col-span-1'} space-y-3`}>
            {/* Filters Bar */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {['all', 'pending', 'accepted', 'in_progress', 'completed', 'cancelled'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setActiveStatus(st)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      activeStatus === st
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st === 'all' ? 'Tất cả' : st === 'pending' ? 'Chờ nhận' : st === 'accepted' ? 'Đã nhận' : st === 'in_progress' ? 'Đang đi' : st === 'completed' ? 'Xong' : 'Hủy'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={activeService}
                  onChange={(e) => setActiveService(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:bg-white focus:outline-hidden"
                >
                  <option value="all">Mọi dịch vụ</option>
                  <option value="car">Ô tô (Car)</option>
                  <option value="bike">Xe máy (Bike)</option>
                  <option value="driver_for_hire">Lái hộ (Drive-hire)</option>
                  <option value="delivery">Giao hàng</option>
                </select>

                <div className="relative w-full sm:w-56">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm khách, tài xế, địa chỉ..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                  <IoSearch className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                </div>
              </div>
            </div>

            {/* Bookings List Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold text-[11px] tracking-wider">
                    <tr>
                      <th className="py-3 px-3.5">Mã & Dịch vụ</th>
                      <th className="py-3 px-3.5">Khách hàng</th>
                      <th className="py-3 px-3.5">Lộ trình di chuyển</th>
                      <th className="py-3 px-3.5">Giá cước</th>
                      <th className="py-3 px-3.5">Tài xế</th>
                      <th className="py-3 px-3.5">Trạng thái</th>
                      <th className="py-3 px-3.5 text-right">Điều phối</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookings.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400 text-sm">
                          {isLoading ? 'Đang tải dữ liệu...' : 'Không có cuốc xe nào phù hợp bộ lọc.'}
                        </td>
                      </tr>
                    ) : (
                      bookings.map((b) => {
                        const isSelected = selectedBooking?.id === b.id
                        const hasStops = Array.isArray(b.stops) && b.stops.length > 0

                        return (
                          <tr
                            key={b.id}
                            onClick={() => {
                              setSelectedBooking(b)
                              setDrawerBooking(b)
                              setIsDrawerOpen(true)
                            }}
                            className={`cursor-pointer transition ${
                              isSelected
                                ? 'bg-blue-50/80 font-medium'
                                : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3 px-3.5">
                              <span className="font-mono font-bold text-slate-900 block">
                                #{b.id.slice(0, 8)}
                              </span>
                              <div className="mt-1">
                                <ServiceBadge serviceType={b.service_type} />
                              </div>
                            </td>

                            <td className="py-3 px-3.5">
                              <span className="font-bold text-slate-900 block truncate max-w-[120px]">
                                {b.customer_name || 'Khách hàng'}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono">
                                {b.customer_phone || '---'}
                              </span>
                            </td>

                            <td className="py-3 px-3.5 max-w-[200px]">
                              <div className="flex items-center gap-1.5 text-slate-800 truncate" title={b.pickup_address}>
                                <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                                <span className="truncate">{b.pickup_address}</span>
                              </div>

                              {hasStops && (
                                <div className="text-[10px] text-amber-700 font-semibold my-0.5 pl-3 flex items-center gap-1">
                                  <span>↳</span>
                                  <span className="bg-amber-100 px-1 rounded">+{b.stops!.length} điểm dừng</span>
                                </div>
                              )}

                              <div className="flex items-center gap-1.5 text-slate-500 truncate mt-0.5" title={b.dropoff_address}>
                                <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                                <span className="truncate">{b.dropoff_address}</span>
                              </div>
                            </td>

                            <td className="py-3 px-3.5">
                              <span className="font-extrabold text-blue-600 block">
                                {formatPrice(b.estimated_price)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {b.distance_km ? `${b.distance_km} km` : ''}
                              </span>
                            </td>

                            <td className="py-3 px-3.5">
                              {b.driver_id ? (
                                <div>
                                  <span className="font-bold text-slate-900 block">{b.driver_name}</span>
                                  <span className="text-[10px] text-slate-500 font-mono">{b.vehicle_plate}</span>
                                </div>
                              ) : b.pending_driver_name ? (
                                <span className="text-[11px] text-amber-600 font-semibold animate-pulse">
                                  Đang mời {b.pending_driver_name}
                                </span>
                              ) : (
                                <span className="text-slate-400 italic">Chưa có</span>
                              )}
                            </td>

                            <td className="py-3 px-3.5">
                              <StatusBadge status={b.status} />
                            </td>

                            <td className="py-3 px-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              {b.status === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenForceModal(b, e)}
                                  className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] rounded-xl shadow-xs transition flex items-center gap-1 ml-auto"
                                  title="Chỉ định tài xế theo bán kính"
                                >
                                  <IoFlash className="w-3 h-3 text-amber-300" />
                                  Gắn cuốc
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBooking(b)
                                    setDrawerBooking(b)
                                    setIsDrawerOpen(true)
                                  }}
                                  className="text-xs text-blue-600 hover:underline font-semibold"
                                >
                                  Chi tiết
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Force Offer Modal */}
      <ForceOfferModal
        booking={forceOfferBookingTarget}
        isOpen={isForceModalOpen}
        onClose={() => setIsForceModalOpen(false)}
        onAssigned={() => {
          fetchBookings()
          fetchOnlineDrivers()
        }}
      />

      {/* Booking Detail Drawer */}
      <BookingDetailDrawer
        booking={drawerBooking}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onForceOffer={(b) => handleOpenForceModal(b)}
      />
    </div>
  )
}
