import React from 'react'
import type { BookingRow } from '@/services/dispatchAdminService'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ServiceBadge } from '@/components/shared/ServiceBadge'
import { formatPrice, formatDateTime, formatDistance } from '@/lib/format'
import { PAYMENT_METHOD_LABEL } from '@/constants/status'
import { CAR_TYPE_LABEL } from '@/constants/services'
import { IoClose, IoLocationOutline, IoTimeOutline, IoPersonOutline, IoCarSportOutline, IoWalletOutline } from 'react-icons/io5'

interface BookingDetailDrawerProps {
  booking: BookingRow | null
  isOpen: boolean
  onClose: () => void
  onForceOffer?: (booking: BookingRow) => void
}

export const BookingDetailDrawer: React.FC<BookingDetailDrawerProps> = ({
  booking,
  isOpen,
  onClose,
  onForceOffer,
}) => {
  if (!isOpen || !booking) return null

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-sm text-blue-400">#{booking.id.slice(0, 8)}</span>
              <ServiceBadge serviceType={booking.service_type} />
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Tạo lúc {formatDateTime(booking.created_at)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <IoClose className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Trạng thái & Thao tác nhanh */}
          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200/60">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">Trạng thái</span>
              <StatusBadge status={booking.status} />
            </div>
            {booking.status === 'pending' && onForceOffer && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onForceOffer(booking)
                }}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition"
              >
                ⚡ Gắn cuốc
              </button>
            )}
          </div>

          {/* Lộ trình di chuyển */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoLocationOutline className="w-4 h-4 text-blue-600" />
              Lộ trình di chuyển
            </h4>

            <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-3">
              {/* Điểm đón */}
              <div className="flex items-start gap-2.5">
                <span className="w-3 h-3 rounded-full bg-blue-600 shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] font-bold text-blue-600 uppercase block">Điểm đón khách</span>
                  <p className="text-xs text-slate-800 font-medium leading-relaxed">{booking.pickup_address}</p>
                </div>
              </div>

              {/* Các điểm dừng stops (từ user_app2) */}
              {Array.isArray(booking.stops) &&
                booking.stops.map((stop, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 pl-0.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0 mt-1" />
                    <div>
                      <span className="text-[11px] font-bold text-amber-600 uppercase block">
                        Điểm dừng {idx + 1} ({stop.type === 'pickup' ? 'Đón thêm' : 'Trả bớt'})
                      </span>
                      <p className="text-xs text-slate-800 leading-relaxed">{stop.address}</p>
                    </div>
                  </div>
                ))}

              {/* Điểm đến */}
              <div className="flex items-start gap-2.5">
                <span className="w-3 h-3 rounded-full bg-red-600 shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] font-bold text-red-600 uppercase block">Điểm trả khách</span>
                  <p className="text-xs text-slate-800 font-medium leading-relaxed">{booking.dropoff_address}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Thông tin khách hàng */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoPersonOutline className="w-4 h-4 text-blue-600" />
              Khách hàng
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Họ và tên:</span>
                <span className="font-bold text-slate-900">{booking.customer_name || 'Khách hàng'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số điện thoại:</span>
                <span className="font-mono font-semibold text-slate-800">{booking.customer_phone || '---'}</span>
              </div>
              {booking.customer_email && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Email:</span>
                  <span className="text-slate-600">{booking.customer_email}</span>
                </div>
              )}
            </div>
          </div>

          {/* Thông tin tài xế tiếp nhận */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoCarSportOutline className="w-4 h-4 text-blue-600" />
              Tài xế thực hiện
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-1.5">
              {booking.driver_id ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Họ tên:</span>
                    <span className="font-bold text-slate-900">{booking.driver_name || 'Tài xế'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Số điện thoại:</span>
                    <span className="font-mono font-semibold text-slate-800">{booking.driver_phone || '---'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Xe & Biển số:</span>
                    <span className="font-bold text-blue-700">
                      {booking.vehicle_plate} ({booking.vehicle_make} {booking.vehicle_model})
                    </span>
                  </div>
                </>
              ) : booking.pending_driver_name ? (
                <div className="text-amber-700 bg-amber-50 p-2 rounded-lg">
                  Đang phát lời mời tới: <b>{booking.pending_driver_name}</b> (Hết hạn {formatDateTime(booking.pending_offer_expires_at)})
                </div>
              ) : (
                <div className="text-slate-500 italic py-1">Chưa có tài xế nhận chuyến</div>
              )}
            </div>
          </div>

          {/* Chi tiết cước phí & Thanh toán */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoWalletOutline className="w-4 h-4 text-blue-600" />
              Cước phí & Thanh toán
            </h4>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Loại xe:</span>
                <span className="font-medium">{CAR_TYPE_LABEL[booking.car_type || ''] || booking.car_type || '4 chỗ'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Quãng đường:</span>
                <span className="font-bold text-slate-800">{formatDistance(booking.distance_km)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hình thức thanh toán:</span>
                <span className="font-semibold text-slate-800">
                  {PAYMENT_METHOD_LABEL[booking.payment_method || 'cash'] || booking.payment_method}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-blue-600">
                <span>Tổng cước ước tính:</span>
                <span>{formatPrice(booking.estimated_price)}</span>
              </div>
            </div>
          </div>

          {/* Dòng thời gian cuốc xe */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <IoTimeOutline className="w-4 h-4 text-blue-600" />
              Tiến trình chuyến đi
            </h4>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/60 text-[11px] space-y-1 text-slate-600 font-mono">
              <div>Khởi tạo: {formatDateTime(booking.created_at)}</div>
              {booking.accepted_at && <div>Tài xế nhận: {formatDateTime(booking.accepted_at)}</div>}
              {booking.arrived_at && <div>Đã đến đón: {formatDateTime(booking.arrived_at)}</div>}
              {booking.started_at && <div>Bắt đầu đi: {formatDateTime(booking.started_at)}</div>}
              {booking.completed_at && <div>Hoàn thành: {formatDateTime(booking.completed_at)}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
