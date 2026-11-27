import { useEffect, useState, useMemo } from 'react'
import { listHandovers, type HandoverItem } from '@/services/handoverAdminService'
import { formatDateTime } from '@/lib/format'
import { toast } from 'sonner'
import {
  IoImages,
  IoReloadOutline,
  IoCarSport,
  IoPersonOutline,
  IoClose,
  IoCheckmarkCircle,
  IoCameraOutline,
} from 'react-icons/io5'

export default function HandoversPage() {
  const [handovers, setHandovers] = useState<HandoverItem[]>([])
  const [activePhase, setActivePhase] = useState<string>('all')
  const [activeSource, setActiveSource] = useState<string>('all')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [selectedPhoto, setSelectedPhoto] = useState<{ url: string | null; path: string; label: string } | null>(null)

  const fetchHandovers = async () => {
    setIsLoading(true)
    const { data, error } = await listHandovers({
      phase: activePhase,
      source: activeSource,
    })
    setIsLoading(false)

    if (error) {
      toast.error('Lỗi tải danh sách ảnh bàn giao: ' + error.message)
    } else {
      setHandovers(data || [])
    }
  }

  useEffect(() => {
    fetchHandovers()
  }, [activePhase, activeSource])

  const stats = useMemo(() => {
    const total = handovers.length
    const pickup = handovers.filter((h) => h.phase === 'pickup').length
    const returned = handovers.filter((h) => h.phase === 'return').length
    const maint = handovers.filter((h) => h.source === 'maintenance').length
    return { total, pickup, returned, maint }
  }, [handovers])

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <IoImages className="text-blue-600" />
            Biên Bản & Ảnh Bàn Giao Xe
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Kiểm tra 4 góc ảnh chụp tình trạng xe (trước và sau) trong các đơn bảo dưỡng, đăng kiểm và thuê tài xế lái hộ.
          </p>
        </div>

        <button
          onClick={fetchHandovers}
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
            <IoImages className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Tổng biên bản</span>
            <span className="text-xl font-extrabold text-blue-600">{stats.total}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
            <IoCameraOutline className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Lúc nhận xe (Pickup)</span>
            <span className="text-xl font-extrabold text-amber-600">{stats.pickup}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">
            <IoCheckmarkCircle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Lúc trả xe (Return)</span>
            <span className="text-xl font-extrabold text-emerald-600">{stats.returned}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center font-bold">
            <IoCarSport className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-medium block">Bảo dưỡng / Gara</span>
            <span className="text-xl font-extrabold text-slate-900">{stats.maint}</span>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs text-xs">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActivePhase('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition ${
              activePhase === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tất cả giai đoạn
          </button>
          <button
            onClick={() => setActivePhase('pickup')}
            className={`px-3 py-1.5 rounded-xl font-bold transition ${
              activePhase === 'pickup' ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Lúc nhận xe (Pickup)
          </button>
          <button
            onClick={() => setActivePhase('return')}
            className={`px-3 py-1.5 rounded-xl font-bold transition ${
              activePhase === 'return' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Lúc trả xe (Return)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeSource}
            onChange={(e) => setActiveSource(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:bg-white focus:outline-hidden"
          >
            <option value="all">Mọi nguồn dịch vụ</option>
            <option value="maintenance">Bảo dưỡng & Đăng kiểm</option>
            <option value="booking">Thuê tài xế lái hộ</option>
          </select>
        </div>
      </div>

      {/* Grid of Handover Cards */}
      {handovers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
          <IoImages className="w-12 h-12 mx-auto text-slate-300 mb-2" />
          <p className="text-sm">
            {isLoading ? 'Đang tải danh sách biên bản...' : 'Chưa có biên bản bàn giao xe nào phù hợp bộ lọc.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {handovers.map((h) => {
            const isPickup = h.phase === 'pickup'
            const angles = ['Đầu xe', 'Đuôi xe', 'Sườn trái', 'Sườn phải']

            return (
              <div
                key={h.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
              >
                {/* Card Header */}
                <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        isPickup ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {isPickup ? 'Bàn giao lúc nhận xe' : 'Bàn giao lúc trả xe'}
                    </span>
                    {h.service_label && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          h.service_label === 'Đăng kiểm hộ'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {h.service_label}
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-slate-500">
                      #{h.reference_id.slice(0, 8)}
                    </span>
                  </div>

                  <span className="text-[11px] text-slate-400 font-medium">
                    {formatDateTime(h.created_at)}
                  </span>
                </div>

                {/* Card Info */}
                <div className="p-4 space-y-3 flex-1 text-xs text-slate-700">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <IoPersonOutline className="text-slate-400 w-4 h-4" />
                      <span className="font-bold text-slate-900">{h.driver_name}</span>
                      {h.driver_phone && (
                        <span className="text-[11px] text-slate-400 font-mono">({h.driver_phone})</span>
                      )}
                    </div>
                    {h.vehicle_info && (
                      <span className="font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {h.vehicle_info}
                      </span>
                    )}
                  </div>

                  {/* 4 Photos Grid */}
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {angles.map((ang, idx) => {
                      const path = h.photo_paths[idx]
                      const url = h.photo_urls?.[idx] || null
                      return (
                        <div
                          key={ang}
                          onClick={() => path && setSelectedPhoto({ url, path, label: ang })}
                          className={`relative aspect-4/3 rounded-xl border overflow-hidden flex flex-col items-center justify-center text-center cursor-pointer transition ${
                            path
                              ? 'bg-slate-100 border-blue-200 hover:border-blue-500'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          {url ? (
                            <>
                              <img
                                src={url}
                                alt={ang}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-slate-900/65 text-white text-[10px] font-bold py-0.5 px-1 truncate">
                                {ang}
                              </span>
                            </>
                          ) : (
                            <div className="p-2 flex flex-col items-center justify-center">
                              <IoCameraOutline className={`w-5 h-5 mb-1 ${path ? 'text-blue-600' : 'text-slate-300'}`} />
                              <span className="text-[10px] font-bold truncate max-w-full block">{ang}</span>
                              <span className="text-[9px] text-slate-400 truncate max-w-full block">
                                {path ? 'Chưa tải được ảnh' : 'Trống'}
                              </span>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {/* Checklist if present */}
                  {Object.keys(h.checklist).length > 0 && (
                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-[11px] space-y-1">
                      <span className="font-semibold text-slate-500 block">Biên bản ghi nhận:</span>
                      <div className="flex flex-wrap gap-2 text-slate-600">
                        {Object.entries(h.checklist).map(([k, v]) => (
                          <span key={k} className="bg-white px-2 py-0.5 rounded border border-slate-200">
                            {k}: <strong>{String(v)}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Photo Modal */}
      {selectedPhoto && (
        <div
          onClick={() => setSelectedPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3 shadow-2xl relative"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-800">
                Chi tiết ảnh bàn giao — {selectedPhoto.label}
              </span>
              <button
                onClick={() => setSelectedPhoto(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 transition"
              >
                <IoClose className="w-5 h-5" />
              </button>
            </div>
            {selectedPhoto.url ? (
              <div className="bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center">
                <img
                  src={selectedPhoto.url}
                  alt={selectedPhoto.label}
                  className="w-full max-h-[70vh] object-contain"
                />
              </div>
            ) : (
              <div className="aspect-4/3 bg-slate-900 rounded-xl flex items-center justify-center text-white p-6 text-center">
                <div className="space-y-2">
                  <IoCameraOutline className="w-12 h-12 mx-auto text-blue-400" />
                  <p className="text-xs text-amber-300">
                    Không tạo được URL xem ảnh. Kiểm tra quyền Admin trên Supabase Storage bucket `booking-proofs`.
                  </p>
                </div>
              </div>
            )}
            <p className="font-mono text-[11px] text-slate-500 break-all">
              Đường dẫn: {selectedPhoto.path}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
