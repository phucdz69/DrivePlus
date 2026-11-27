import { useEffect, useState, useMemo } from 'react'
import {
  listMaintenanceAppointments,
  subscribeToMaintenance,
  type MaintenanceRow,
} from '@/services/maintenanceAdminService'
import { formatPrice, formatDateTime } from '@/lib/format'
import { toast } from 'sonner'
import {
  IoConstruct,
  IoReloadOutline,
  IoSearch,
  IoCarSport,
  IoTimeOutline,
  IoCheckmarkDoneCircle,
  IoClose,
  IoLocationOutline,
  IoPersonOutline,
  IoShieldCheckmarkOutline,
} from 'react-icons/io5'

export default function MaintenancePage() {
  const [appointments, setAppointments] = useState<MaintenanceRow[]>([])
  const [activeType, setActiveType] = useState<string>('all')
  const [activeStatus, setActiveStatus] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [selectedItem, setSelectedItem] = useState<MaintenanceRow | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false)

  const fetchAppointments = async () => {
    setIsLoading(true)
    const { data, error } = await listMaintenanceAppointments({
      serviceType: activeType,
      status: activeStatus,
      search,
    })
    setIsLoading(false)

    if (error) {
      toast.error('Lỗi tải danh sách bảo dưỡng/đăng kiểm: ' + error.message)
    } else {
      setAppointments(data || [])
    }
  }

  useEffect(() => {
    fetchAppointments()
  }, [activeType, activeStatus])

  useEffect(() => {
    const unsub = subscribeToMaintenance(() => {
      fetchAppointments()
    })
    return () => unsub?.()
  }, [activeType, activeStatus, search])

  const stats = useMemo(() => {
    const periodic = appointments.filter((a) => a.service_type === 'periodic').length
    const inspection = appointments.filter((a) => a.service_type === 'inspection').length
    const inProgress = appointments.filter((a) => a.status === 'in_progress').length
    const completed = appointments.filter((a) => a.status === 'completed').length
    return { periodic, inspection, inProgress, completed }
  }, [appointments])

  const getStageLabel = (stage?: string | null) => {
    switch (stage) {
      case 'accepted':
        return { label: 'Tài xế đã nhận', bg: '#EFF6FF', color: '#1D4ED8' }
      case 'arrived':
        return { label: 'Đã đến lấy xe', bg: '#FEF3C7', color: '#D97706' }
      case 'picked_up':
        return { label: 'Đang mang tới gara', bg: '#FDE68A', color: '#B45309' }
      case 'at_center':
        return { label: 'Xe đang ở cơ sở', bg: '#E0E7FF', color: '#4338CA' }
      case 'returning':
        return { label: 'Đang trả về cho khách', bg: '#DBEAFE', color: '#1E40AF' }
      case 'delivered':
        return { label: 'Đã trả xe hoàn tất', bg: '#D1FAE5', color: '#065F46' }
      default:
        return { label: 'Chưa có tài xế', bg: '#F1F5F9', color: '#64748B' }
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <IoConstruct className="text-blue-600" />
            Quản Lý Bảo Dưỡng & Đăng Kiểm Xe
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tiến trình bảo dưỡng định kỳ, đăng kiểm hộ và bàn giao xe từ khách tới cơ sở dịch vụ.
          </p>
        </div>

        <button
          onClick={fetchAppointments}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-xs transition"
        >
          <IoReloadOutline className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
            <IoConstruct className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Bảo dưỡng</span>
            <span className="text-xl font-extrabold text-blue-600">{stats.periodic}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold">
            <IoShieldCheckmarkOutline className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Đăng kiểm</span>
            <span className="text-xl font-extrabold text-purple-600">{stats.inspection}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
            <IoTimeOutline className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Đang thực hiện</span>
            <span className="text-xl font-extrabold text-amber-600">{stats.inProgress}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">
            <IoCheckmarkDoneCircle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Đã hoàn tất</span>
            <span className="text-xl font-extrabold text-emerald-600">{stats.completed}</span>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
        {/* Type Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            onClick={() => setActiveType('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
              activeType === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tất cả
          </button>
          <button
            onClick={() => setActiveType('periodic')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              activeType === 'periodic' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <IoConstruct className="w-3.5 h-3.5" />
            Bảo dưỡng
          </button>
          <button
            onClick={() => setActiveType('inspection')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              activeType === 'inspection' ? 'bg-purple-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <IoShieldCheckmarkOutline className="w-3.5 h-3.5" />
            Đăng kiểm
          </button>
        </div>

        {/* Status Dropdown & Search */}
        <div className="flex items-center gap-2">
          <select
            value={activeStatus}
            onChange={(e) => setActiveStatus(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:bg-white focus:outline-hidden"
          >
            <option value="all">Mọi trạng thái</option>
            <option value="pending">Chờ xử lý</option>
            <option value="in_progress">Đang thực hiện</option>
            <option value="completed">Đã hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>

          <div className="relative sm:w-64">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm khách, xe, biển số, cơ sở..."
              className="w-full pl-9 pr-4 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
            <IoSearch className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold text-[11px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Dịch vụ & Mã</th>
                <th className="py-3 px-4">Khách hàng</th>
                <th className="py-3 px-4">Phương tiện</th>
                <th className="py-3 px-4">Cơ sở / Gara</th>
                <th className="py-3 px-4">Tài xế phụ trách</th>
                <th className="py-3 px-4">Giá thương lượng</th>
                <th className="py-3 px-4">Tiến độ xe</th>
                <th className="py-3 px-4 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 text-sm">
                    {isLoading ? 'Đang tải dữ liệu...' : 'Không có đơn bảo dưỡng/đăng kiểm nào.'}
                  </td>
                </tr>
              ) : (
                appointments.map((a) => {
                  const stage = getStageLabel(a.driver_stage)
                  const totalQuoted = Number(a.repair_quote || 0) + Number(a.transport_fee || 0)
                  const hasQuote = a.repair_quote != null || a.transport_fee != null
                  return (
                    <tr
                      key={a.id}
                      onClick={() => {
                        setSelectedItem(a)
                        setIsDrawerOpen(true)
                      }}
                      className="cursor-pointer hover:bg-slate-50/80 transition"
                    >
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-slate-900 block">
                          #{a.id.slice(0, 8)}
                        </span>
                        <span
                          className={`inline-block px-2 py-0.5 mt-1 rounded text-[10px] font-bold ${
                            a.service_type === 'inspection'
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {a.service_type === 'inspection' ? 'Đăng kiểm' : 'Bảo dưỡng'}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 block">{a.customer_name}</span>
                        <span className="text-[11px] text-slate-500 font-mono">{a.customer_phone}</span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <IoCarSport className="text-slate-400 w-3.5 h-3.5 shrink-0" />
                          <span className="font-medium text-slate-800">{a.car_model}</span>
                        </div>
                        {a.license_plate && (
                          <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 mt-0.5 inline-block border border-slate-200">
                            {a.license_plate}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 max-w-[200px] truncate">
                        <span className="font-semibold text-slate-800 block truncate" title={a.center_name || 'Chưa chọn'}>
                          {a.center_name || 'Chưa chọn cơ sở'}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate">
                          Hẹn: {formatDateTime(a.scheduled_at)}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        {a.driver_name ? (
                          <div>
                            <span className="font-bold text-slate-900 block">{a.driver_name}</span>
                            <span className="text-[10px] text-slate-500 font-mono">{a.driver_phone}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Chưa nhận đơn</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {hasQuote ? (
                          <div>
                            <span className="font-extrabold text-blue-600 block">
                              {formatPrice(totalQuoted)}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {a.customer_approved_at
                                ? '✓ Khách đã duyệt'
                                : a.status === 'quoted'
                                  ? 'Chờ khách duyệt'
                                  : 'Đã báo giá'}
                              {' • '}
                              {a.payment_method === 'wallet' ? 'Ví' : 'Tiền mặt'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Chưa báo giá</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold"
                          style={{ backgroundColor: stage.bg, color: stage.color }}
                        >
                          {stage.label}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          className="text-xs text-blue-600 hover:underline font-semibold"
                        >
                          Xem
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Drawer */}
      {isDrawerOpen && selectedItem && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div>
                <span className="text-xs font-mono text-slate-400 block">Đơn #{selectedItem.id.slice(0, 8)}</span>
                <h2 className="text-lg font-bold">
                  {selectedItem.service_type === 'inspection' ? 'Đơn Đăng Kiểm Xe' : 'Đơn Bảo Dưỡng Định Kỳ'}
                </h2>
              </div>
              <button
                onClick={() => setIsDrawerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <IoClose className="w-6 h-6" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="p-5 flex-1 overflow-y-auto space-y-5 text-xs text-slate-700">
              {/* Status Section */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">Tiến trình vận chuyển:</span>
                  <span
                    className="px-2 py-0.5 rounded text-[11px] font-bold"
                    style={{
                      backgroundColor: getStageLabel(selectedItem.driver_stage).bg,
                      color: getStageLabel(selectedItem.driver_stage).color,
                    }}
                  >
                    {getStageLabel(selectedItem.driver_stage).label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">Trạng thái hồ sơ:</span>
                  <span className="font-bold text-slate-900 uppercase">{selectedItem.status}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">Phí nhận & giao xe:</span>
                  <span className="font-bold text-slate-800">
                    {selectedItem.transport_fee != null ? formatPrice(selectedItem.transport_fee) : 'Chưa báo'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">
                    {selectedItem.service_type === 'inspection'
                      ? 'Lệ phí trạm / biên lai:'
                      : 'Chi phí sửa chữa / bảo dưỡng:'}
                  </span>
                  <span className="font-bold text-slate-800">
                    {selectedItem.repair_quote != null ? formatPrice(selectedItem.repair_quote) : 'Chưa báo'}
                  </span>
                </div>
                {(selectedItem.repair_quote != null || selectedItem.transport_fee != null) && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="font-bold text-slate-700">Tổng giá thương lượng:</span>
                    <span className="font-extrabold text-sm text-blue-600">
                      {formatPrice(Number(selectedItem.repair_quote || 0) + Number(selectedItem.transport_fee || 0))}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">Thanh toán:</span>
                  <span className="font-bold text-slate-900">
                    {selectedItem.payment_method === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'}
                    {selectedItem.customer_approved_at ? ' (Khách đã đồng ý)' : ''}
                  </span>
                </div>
                {selectedItem.negotiated_note && (
                  <div className="pt-1 text-slate-600">
                    <span className="font-semibold text-slate-500">Ghi chú báo giá: </span>
                    {selectedItem.negotiated_note}
                  </div>
                )}
              </div>

              {/* Customer Info */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Khách Hàng
                </span>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <IoPersonOutline className="text-slate-400 w-4 h-4" />
                    <span className="font-bold text-slate-900">{selectedItem.customer_name}</span>
                  </div>
                  <div className="text-slate-500 font-mono pl-6">{selectedItem.customer_phone}</div>
                  {selectedItem.pickup_address && (
                    <div className="flex items-start gap-2 pt-1 border-t border-slate-100 mt-1">
                      <IoLocationOutline className="text-blue-600 w-4 h-4 shrink-0 mt-0.5" />
                      <span className="text-slate-700">{selectedItem.pickup_address}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Vehicle Info */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Thông Tin Xe
                </span>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Dòng xe:</span>
                    <span className="font-bold text-slate-900">{selectedItem.car_model}</span>
                  </div>
                  {selectedItem.license_plate && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Biển số:</span>
                      <span className="font-mono font-bold bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                        {selectedItem.license_plate}
                      </span>
                    </div>
                  )}
                  {selectedItem.registration_year && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Năm sản xuất / ĐK:</span>
                      <span className="font-medium text-slate-700">{selectedItem.registration_year}</span>
                    </div>
                  )}
                  {selectedItem.service_type === 'inspection' && selectedItem.inspection_details ? (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      {selectedItem.inspection_details.vehicle_group_label && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Nhóm xe:</span>
                          <span className="font-semibold text-slate-800">
                            {selectedItem.inspection_details.vehicle_group_label}
                          </span>
                        </div>
                      )}
                      {selectedItem.inspection_details.plate_color_label && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Màu biển số:</span>
                          <span className="font-semibold text-slate-800">
                            {selectedItem.inspection_details.plate_color_label}
                          </span>
                        </div>
                      )}
                      {selectedItem.inspection_details.expiry_status_label && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tình trạng tem:</span>
                          <span className="font-semibold text-purple-700">
                            {selectedItem.inspection_details.expiry_status_label}
                            {selectedItem.inspection_details.expiry_date
                              ? ` (${selectedItem.inspection_details.expiry_date})`
                              : ''}
                          </span>
                        </div>
                      )}
                      {Array.isArray(selectedItem.inspection_details.document_labels) &&
                        selectedItem.inspection_details.document_labels.length > 0 && (
                          <div>
                            <span className="text-slate-500 block mb-1">Giấy tờ sẵn có:</span>
                            <div className="flex flex-wrap gap-1">
                              {selectedItem.inspection_details.document_labels.map((doc) => (
                                <span
                                  key={doc}
                                  className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold"
                                >
                                  {doc}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      {Array.isArray(selectedItem.inspection_details.addon_labels) &&
                        selectedItem.inspection_details.addon_labels.length > 0 && (
                          <div>
                            <span className="text-slate-500 block mb-1">Hỗ trợ thêm:</span>
                            <div className="flex flex-wrap gap-1">
                              {selectedItem.inspection_details.addon_labels.map((addon) => (
                                <span
                                  key={addon}
                                  className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-semibold"
                                >
                                  {addon}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      {selectedItem.inspection_details.customer_note && (
                        <div className="text-slate-600 pt-1">
                          <span className="text-slate-500 font-semibold">Ghi chú: </span>
                          {selectedItem.inspection_details.customer_note}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {selectedItem.last_maintenance && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Bảo dưỡng gần nhất:</span>
                          <span className="font-medium text-slate-700">{selectedItem.last_maintenance}</span>
                        </div>
                      )}
                      {selectedItem.note && (
                        <div className="pt-1.5 border-t border-slate-100 text-slate-600">
                          <span className="text-slate-500 font-semibold">Yêu cầu: </span>
                          {selectedItem.note}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Service Center Info */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  {selectedItem.service_type === 'inspection' ? 'Trung Tâm Đăng Kiểm' : 'Cơ Sở Bảo Dưỡng'}
                </span>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <span className="font-bold text-slate-900 block">{selectedItem.center_name || 'Chưa chỉ định'}</span>
                  {selectedItem.center_address && (
                    <span className="text-slate-500 block">{selectedItem.center_address}</span>
                  )}
                  <div className="text-[11px] text-blue-600 font-medium pt-1">
                    Thời gian hẹn: {formatDateTime(selectedItem.scheduled_at)}
                  </div>
                </div>
              </div>

              {/* Assigned Driver */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Tài Xế Thực Hiện
                </span>
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  {selectedItem.driver_name ? (
                    <div>
                      <div className="font-bold text-slate-900">{selectedItem.driver_name}</div>
                      <div className="text-slate-500 font-mono">{selectedItem.driver_phone}</div>
                    </div>
                  ) : (
                    <span className="text-slate-400 italic">Đơn chưa có tài xế nhận</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
