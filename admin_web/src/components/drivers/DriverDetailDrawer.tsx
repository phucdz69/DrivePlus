import React, { useState } from 'react'
import { setDriverStatus, type DriverRow } from '@/services/driverAdminService'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatDateTime } from '@/lib/format'
import { toast } from 'sonner'
import {
  IoClose,
  IoCheckmarkCircle,
  IoBan,
  IoPersonOutline,
  IoCardOutline,
  IoCarSportOutline,
  IoStar,
  IoLocationOutline,
} from 'react-icons/io5'

interface DriverDetailDrawerProps {
  driver: DriverRow | null
  isOpen: boolean
  onClose: () => void
  onStatusUpdated: () => void
}

export const DriverDetailDrawer: React.FC<DriverDetailDrawerProps> = ({
  driver,
  isOpen,
  onClose,
  onStatusUpdated,
}) => {
  const [isUpdating, setIsUpdating] = useState<boolean>(false)
  const [suspendReason, setSuspendReason] = useState<string>('')
  const [showSuspendInput, setShowSuspendInput] = useState<boolean>(false)

  if (!isOpen || !driver) return null

  const handleUpdateStatus = async (newStatus: 'approved' | 'suspended') => {
    setIsUpdating(true)
    const reason = newStatus === 'suspended' ? suspendReason.trim() : undefined
    const { error } = await setDriverStatus(driver.id, newStatus, reason)
    setIsUpdating(false)

    if (error) {
      toast.error('Cập nhật trạng thái thất bại: ' + error.message)
    } else {
      toast.success(
        newStatus === 'approved'
          ? `Đã duyệt thành công tài xế ${driver.full_name}!`
          : `Đã khóa tài xế ${driver.full_name}.`
      )
      setShowSuspendInput(false)
      setSuspendReason('')
      onStatusUpdated()
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-base shadow">
              {driver.full_name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 className="font-bold text-base">{driver.full_name}</h3>
              <p className="text-xs text-slate-400 font-mono">
                {driver.driver_code || 'ID: ' + driver.id.slice(0, 8)}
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

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Trạng thái hoạt động */}
          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200/60">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">Trạng thái duyệt</span>
              <StatusBadge status={driver.status} type="driver" />
            </div>

            <div className="text-right">
              <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">Kết nối Online</span>
              <span
                className={`inline-flex items-center text-xs font-bold px-2 py-0.5 rounded-full ${
                  driver.is_online ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                    driver.is_online ? 'bg-emerald-500 animate-ping' : 'bg-slate-400'
                  }`}
                />
                {driver.is_online ? 'Đang online' : 'Ngoại tuyến'}
              </span>
            </div>
          </div>

          {/* Thống kê hoạt động */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                <IoStar className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs text-amber-700 font-semibold block">Đánh giá</span>
                <span className="text-base font-extrabold text-amber-900">{driver.rating || 4.5} ★</span>
              </div>
            </div>

            <div className="p-3 bg-blue-50 rounded-xl border border-blue-200/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                <IoCarSportOutline className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs text-blue-700 font-semibold block">Hoàn thành</span>
                <span className="text-base font-extrabold text-blue-900">{driver.completed_trips || 0} cuốc</span>
              </div>
            </div>
          </div>

          {/* Thông tin liên hệ cá nhân */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoPersonOutline className="w-4 h-4 text-blue-600" />
              Thông tin liên hệ
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Số điện thoại:</span>
                <span className="font-mono font-bold text-slate-800">{driver.phone || '---'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Email:</span>
                <span className="text-slate-700 font-medium">{driver.email || '---'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ngày đăng ký:</span>
                <span className="text-slate-600">{formatDateTime(driver.created_at)}</span>
              </div>
            </div>
          </div>

          {/* Giấy tờ lái xe (eKYC) */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoCardOutline className="w-4 h-4 text-blue-600" />
              Giấy phép & Định danh
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Số GPLX:</span>
                <span className="font-mono font-bold text-slate-900">{driver.license_number || '---'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hạng bằng lái:</span>
                <span className="font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                  {driver.license_class || 'B2'}
                </span>
              </div>
              {driver.national_id && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Số CCCD:</span>
                  <span className="font-mono text-slate-800">{driver.national_id}</span>
                </div>
              )}
            </div>
          </div>

          {/* Phương tiện đăng ký */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoCarSportOutline className="w-4 h-4 text-blue-600" />
              Thông tin xe hoạt động
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Biển số xe:</span>
                <span className="font-mono font-bold text-slate-900 bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300">
                  {driver.vehicle_plate || '---'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Dòng xe:</span>
                <span className="font-bold text-slate-800">
                  {driver.vehicle_make} {driver.vehicle_model}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số chỗ ngồi:</span>
                <span className="font-medium text-slate-700">{driver.vehicle_seats || 4} chỗ</span>
              </div>
            </div>
          </div>

          {/* Vị trí GPS hiện tại */}
          {driver.lat && driver.lng && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <IoLocationOutline className="w-4 h-4 text-blue-600" />
                Vị trí GPS thời gian thực
              </h4>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/60 text-[11px] text-slate-600 space-y-1 font-mono">
                <div>Tọa độ: {driver.lat.toFixed(5)}, {driver.lng.toFixed(5)}</div>
                <div>Cập nhật lúc: {formatDateTime(driver.location_updated_at)}</div>
              </div>
            </div>
          )}

          {/* Khung nhập lý do khi khóa tài khoản */}
          {showSuspendInput && (
            <div className="p-4 bg-red-50 rounded-xl border border-red-200 space-y-3 animate-in fade-in">
              <label className="text-xs font-bold text-red-900 block">
                Lý do khóa tài xế:
              </label>
              <textarea
                rows={2}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Nhập lý do khóa (vi phạm chính sách, rating quá thấp...)"
                className="w-full p-2 text-xs border border-red-300 rounded-lg bg-white focus:ring-2 focus:ring-red-500 focus:outline-hidden"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSuspendInput(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleUpdateStatus('suspended')}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 transition"
                >
                  Xác nhận khóa
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
          {driver.status === 'pending' && (
            <>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => setShowSuspendInput(true)}
                className="px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition flex items-center gap-1.5"
              >
                <IoBan className="w-4 h-4" />
                Từ chối
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => handleUpdateStatus('approved')}
                className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition shadow-sm flex items-center gap-1.5"
              >
                <IoCheckmarkCircle className="w-4 h-4" />
                {isUpdating ? 'Đang duyệt...' : 'Duyệt tài xế'}
              </button>
            </>
          )}

          {driver.status === 'approved' && !showSuspendInput && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => setShowSuspendInput(true)}
              className="px-4 py-2 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition flex items-center gap-1.5"
            >
              <IoBan className="w-4 h-4" />
              Khóa tài khoản
            </button>
          )}

          {driver.status === 'suspended' && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => handleUpdateStatus('approved')}
              className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition shadow-sm flex items-center gap-1.5"
            >
              <IoCheckmarkCircle className="w-4 h-4" />
              {isUpdating ? 'Đang mở khóa...' : 'Mở khóa tài khoản'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
