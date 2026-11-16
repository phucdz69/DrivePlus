import React, { useEffect, useState } from 'react'
import { getDriversInRadius, forceOfferBooking, type BookingRow, type CandidateDriver } from '@/services/dispatchAdminService'
import { formatDistance } from '@/lib/format'
import { toast } from 'sonner'
import { IoClose, IoFlash, IoSearch, IoCarSport, IoStar } from 'react-icons/io5'

interface ForceOfferModalProps {
  booking: BookingRow | null
  isOpen: boolean
  onClose: () => void
  onAssigned: () => void
}

const PRESET_RADII = [1, 2, 5, 10, 20, 50]

export const ForceOfferModal: React.FC<ForceOfferModalProps> = ({
  booking,
  isOpen,
  onClose,
  onAssigned,
}) => {
  const [radiusKm, setRadiusKm] = useState<number>(5)
  const [drivers, setDrivers] = useState<CandidateDriver[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null)
  const [isAssigning, setIsAssigning] = useState<boolean>(false)

  // Tải danh sách tài xế trong bán kính khi mở modal hoặc đổi bán kính
  const fetchDrivers = async (r: number) => {
    if (!booking) return
    setIsLoading(true)
    const { data, error } = await getDriversInRadius(booking.id, r, {
      lat: booking.pickup_lat,
      lng: booking.pickup_lng,
    })
    setIsLoading(false)

    if (error) {
      toast.error('Lỗi quét tài xế: ' + error.message)
      setDrivers([])
    } else {
      setDrivers(data || [])
      // Nếu tài xế đang chọn không còn nằm trong danh sách mới, bỏ chọn
      if (selectedDriverId && !data?.some((d) => d.driver_id === selectedDriverId)) {
        setSelectedDriverId(null)
      }
    }
  }

  useEffect(() => {
    if (isOpen && booking) {
      fetchDrivers(radiusKm)
    }
  }, [isOpen, booking, radiusKm])

  if (!isOpen || !booking) return null

  const handleAssign = async () => {
    if (!selectedDriverId) {
      toast.warning('Vui lòng chọn một tài xế trong danh sách')
      return
    }

    const selectedDriver = drivers.find((d) => d.driver_id === selectedDriverId)
    setIsAssigning(true)
    const { error } = await forceOfferBooking(booking.id, selectedDriverId, 60)
    setIsAssigning(false)

    if (error) {
      toast.error('Gắn cuốc thất bại: ' + error.message)
    } else {
      toast.success(
        `Đã gắn cuốc thành công cho tài xế ${selectedDriver?.driver_name || ''}! Đang phát chuông tới driver_app.`
      )
      onAssigned()
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
              <IoFlash className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="font-bold text-base">Gắn Cuốc Thủ Công (Chỉ định Tài Xế)</h3>
              <p className="text-xs text-slate-400">
                Chuyến #{booking.id.slice(0, 8)} • Khách: {booking.customer_name || 'Khách hàng'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <IoClose className="w-5 h-5" />
          </button>
        </div>

        {/* Thông tin chuyến & Bộ lọc bán kính */}
        <div className="p-6 border-b border-slate-100 bg-slate-50 space-y-4">
          <div className="text-xs text-slate-600 space-y-1">
            <div className="flex items-start gap-1">
              <strong className="text-slate-800 shrink-0">Điểm đón:</strong>
              <span className="truncate">{booking.pickup_address}</span>
            </div>
            <div className="flex items-start gap-1">
              <strong className="text-slate-800 shrink-0">Điểm đến:</strong>
              <span className="truncate">{booking.dropoff_address}</span>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-500 pt-1">
              <span>Loại xe yêu cầu: <b className="text-blue-600">{booking.car_type || 'Bất kỳ'}</b></span>
              <span>Dịch vụ: <b>{booking.service_type}</b></span>
            </div>
          </div>

          {/* Chọn bán kính */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <IoSearch className="w-3.5 h-3.5 text-blue-600" />
                Quét tài xế trong bán kính: <span className="text-blue-600 text-sm">{radiusKm} km</span>
              </label>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_RADII.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                    radiusKm === r
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {r} km
                </button>
              ))}

              <div className="flex items-center gap-1 ml-auto">
                <span className="text-xs text-slate-500">Tùy chỉnh:</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 px-2 py-1 text-xs border border-slate-300 rounded-lg text-center font-bold text-blue-600 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-500">km</span>
              </div>
            </div>
          </div>
        </div>

        {/* Danh sách tài xế quét được */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
            <span>TÀI XẾ ĐANG ONLINE ({drivers.length})</span>
            {isLoading && <span className="text-blue-600 animate-pulse">Đang quét vị trí...</span>}
          </div>

          {drivers.length === 0 && !isLoading ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              <IoCarSport className="w-12 h-12 mx-auto text-slate-300 mb-2" />
              <p className="font-medium text-slate-600">Không tìm thấy tài xế online trong bán kính {radiusKm} km</p>
              <p className="text-xs mt-1 text-slate-400">Hãy thử tăng bán kính quét lên 10 km hoặc 20 km</p>
            </div>
          ) : (
            drivers.map((d) => {
              const isSelected = selectedDriverId === d.driver_id
              const isMismatched = booking.car_type && d.vehicle_type && booking.car_type !== d.vehicle_type

              return (
                <div
                  key={d.driver_id}
                  onClick={() => setSelectedDriverId(d.driver_id)}
                  className={`p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 shadow-sm ring-2 ring-blue-500/20'
                      : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="driverSelection"
                      checked={isSelected}
                      onChange={() => setSelectedDriverId(d.driver_id)}
                      className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                    />

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{d.driver_name}</span>
                        <span className="text-xs text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                          {d.driver_code || d.vehicle_plate}
                        </span>
                        <span className="flex items-center text-xs text-amber-600 font-bold">
                          <IoStar className="w-3.5 h-3.5 mr-0.5 text-amber-500" />
                          {d.rating || 4.8}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                        <span>{d.vehicle_make} {d.vehicle_model}</span>
                        <span>•</span>
                        <span>{d.vehicle_seats} chỗ</span>
                        <span>•</span>
                        <span>SĐT: {d.driver_phone || '---'}</span>
                      </div>

                      {isMismatched && (
                        <span className="inline-block mt-1 text-[11px] text-amber-600 font-medium">
                          ⚠️ Xe khác loại khách yêu cầu ({d.vehicle_seats} chỗ)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-extrabold text-blue-600">
                      {formatDistance(d.distance_km)}
                    </div>
                    <span className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full inline-block mt-1">
                      Online
                    </span>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            {selectedDriverId ? 'Đã chọn 1 tài xế' : 'Vui lòng chọn 1 tài xế để gắn cuốc'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isAssigning}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleAssign}
              disabled={!selectedDriverId || isAssigning}
              className="px-5 py-2 text-xs font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none transition shadow-sm flex items-center gap-1.5"
            >
              <IoFlash className="w-4 h-4 text-amber-300" />
              {isAssigning ? 'Đang gắn cuốc...' : 'Gắn cuốc cho tài xế này'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
