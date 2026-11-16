import React, { useEffect, useRef, useState } from 'react'
import type { BookingRow, CandidateDriver } from '@/services/dispatchAdminService'

declare const maplibregl: any

interface LiveDispatchMapProps {
  selectedBooking?: BookingRow | null
  onlineDrivers?: CandidateDriver[]
  radiusKm?: number
  onSelectDriver?: (driver: CandidateDriver) => void
  className?: string
}

const GOONG_TILES_KEY = 'X60O16zhLiD4gerquk37kLy3kp3sfwYcfVnViQ3C'

export const LiveDispatchMap: React.FC<LiveDispatchMapProps> = ({
  selectedBooking,
  onlineDrivers = [],
  radiusKm,
  onSelectDriver,
  className = '',
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const [mapReady, setMapReady] = useState(false)

  // Khởi tạo bản đồ
  useEffect(() => {
    if (!mapContainerRef.current) return
    if (typeof maplibregl === 'undefined') {
      console.warn('MapLibre GL chưa nạp xong từ CDN')
      return
    }

    if (mapInstanceRef.current) return

    const defaultCenter =
      selectedBooking?.pickup_lng && selectedBooking?.pickup_lat
        ? [Number(selectedBooking.pickup_lng), Number(selectedBooking.pickup_lat)]
        : [105.854444, 21.028511] // Mặc định Hà Nội

    try {
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: `https://tiles.goong.io/assets/goong_map_web.json?api_key=${GOONG_TILES_KEY}`,
        center: defaultCenter,
        zoom: 13,
      })

      map.addControl(new maplibregl.NavigationControl(), 'top-right')
      map.on('load', () => {
        setMapReady(true)
      })
      mapInstanceRef.current = map
      setMapReady(true)
    } catch (e) {
      console.error('Lỗi khởi tạo bản đồ MapLibre:', e)
    }

    return () => {
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove()
        } catch {}
        mapInstanceRef.current = null
      }
    }
  }, [])

  // Cập nhật Markers và lộ trình khi dữ liệu đổi
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || typeof maplibregl === 'undefined') return

    try {
      // Xóa markers cũ
      markersRef.current.forEach((m) => {
        try {
          m.remove()
        } catch {}
      })
      markersRef.current = []

      const bounds = new maplibregl.LngLatBounds()
      let hasPoints = false

      // 1. Marker Điểm đón (Pickup)
      if (selectedBooking?.pickup_lng && selectedBooking?.pickup_lat) {
        const pLng = Number(selectedBooking.pickup_lng)
        const pLat = Number(selectedBooking.pickup_lat)

        if (!isNaN(pLng) && !isNaN(pLat)) {
          const el = document.createElement('div')
          el.className =
            'flex items-center justify-center w-8 h-8 rounded-full bg-blue-600 text-white font-bold shadow-lg border-2 border-white'
          el.innerHTML = 'Đón'

          const pickupMarker = new maplibregl.Marker({ element: el })
            .setLngLat([pLng, pLat])
            .setPopup(
              new maplibregl.Popup({ offset: 25 }).setHTML(
                `<div class="p-2 text-xs">
                  <strong class="text-blue-600">Điểm đón khách</strong>
                  <p class="mt-1">${selectedBooking.pickup_address || ''}</p>
                </div>`,
              ),
            )
            .addTo(map)

          markersRef.current.push(pickupMarker)
          bounds.extend([pLng, pLat])
          hasPoints = true
        }
      }

      // 2. Markers Điểm dừng (Stops) từ user_app2
      if (Array.isArray(selectedBooking?.stops)) {
        selectedBooking.stops.forEach((stop, idx) => {
          if (stop && stop.lng && stop.lat) {
            const sLng = Number(stop.lng)
            const sLat = Number(stop.lat)

            if (!isNaN(sLng) && !isNaN(sLat)) {
              const sEl = document.createElement('div')
              sEl.className =
                'flex items-center justify-center w-7 h-7 rounded-full bg-amber-500 text-white font-bold text-xs shadow-md border-2 border-white'
              sEl.innerHTML = `${idx + 1}`

              const stopMarker = new maplibregl.Marker({ element: sEl })
                .setLngLat([sLng, sLat])
                .setPopup(
                  new maplibregl.Popup({ offset: 25 }).setHTML(
                    `<div class="p-2 text-xs">
                      <strong class="text-amber-600">Điểm dừng ${idx + 1} (${stop.type === 'pickup' ? 'Đón thêm' : 'Trả bớt'})</strong>
                      <p class="mt-1">${stop.address || ''}</p>
                    </div>`,
                  ),
                )
                .addTo(map)

              markersRef.current.push(stopMarker)
              bounds.extend([sLng, sLat])
              hasPoints = true
            }
          }
        })
      }

      // 3. Marker Điểm đến (Dropoff)
      if (selectedBooking?.dropoff_lng && selectedBooking?.dropoff_lat) {
        const dLng = Number(selectedBooking.dropoff_lng)
        const dLat = Number(selectedBooking.dropoff_lat)

        if (!isNaN(dLng) && !isNaN(dLat)) {
          const el = document.createElement('div')
          el.className =
            'flex items-center justify-center w-8 h-8 rounded-full bg-red-600 text-white font-bold shadow-lg border-2 border-white'
          el.innerHTML = 'Đến'

          const dropMarker = new maplibregl.Marker({ element: el })
            .setLngLat([dLng, dLat])
            .setPopup(
              new maplibregl.Popup({ offset: 25 }).setHTML(
                `<div class="p-2 text-xs">
                  <strong class="text-red-600">Điểm đến</strong>
                  <p class="mt-1">${selectedBooking.dropoff_address || ''}</p>
                </div>`,
              ),
            )
            .addTo(map)

          markersRef.current.push(dropMarker)
          bounds.extend([dLng, dLat])
          hasPoints = true
        }
      }

      // 4. Markers các tài xế online
      onlineDrivers.forEach((driver) => {
        if (driver && driver.lng && driver.lat) {
          const drLng = Number(driver.lng)
          const drLat = Number(driver.lat)

          if (!isNaN(drLng) && !isNaN(drLat)) {
            const drEl = document.createElement('div')
            drEl.className =
              'flex flex-col items-center cursor-pointer transition-transform hover:scale-110'
            drEl.innerHTML = `
              <div class="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow">
                ${driver.vehicle_plate || driver.driver_name}
              </div>
              <div class="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white shadow-md flex items-center justify-center text-white text-[11px]">
                🚗
              </div>
            `

            drEl.onclick = () => {
              onSelectDriver?.(driver)
            }

            const driverMarker = new maplibregl.Marker({ element: drEl })
              .setLngLat([drLng, drLat])
              .setPopup(
                new maplibregl.Popup({ offset: 25 }).setHTML(
                  `<div class="p-2 text-xs">
                    <strong class="text-emerald-700">${driver.driver_name}</strong>
                    <p class="text-gray-600">${driver.vehicle_plate || ''} • ${driver.vehicle_make || ''} ${driver.vehicle_model || ''}</p>
                    <p class="mt-1 font-semibold text-blue-600">Cách đón: ${driver.distance_km != null ? driver.distance_km + ' km' : 'Đang online'}</p>
                  </div>`,
                ),
              )
              .addTo(map)

            markersRef.current.push(driverMarker)
            bounds.extend([drLng, drLat])
            hasPoints = true
          }
        }
      })

      if (hasPoints) {
        try {
          map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 1000 })
        } catch {
          // Bỏ qua lỗi nếu bounds cùng 1 điểm
        }
      }
    } catch (err) {
      console.warn('Lỗi cập nhật markers trên bản đồ:', err)
    }
  }, [selectedBooking, onlineDrivers, radiusKm, mapReady])

  return (
    <div
      className={`relative w-full h-full min-h-[400px] rounded-2xl overflow-hidden shadow-inner border border-slate-200 bg-slate-100 ${className}`}
    >
      <div ref={mapContainerRef} className="w-full h-full min-h-[400px]" />

      {/* Chú thích bản đồ (Legend) */}
      <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur-sm px-3 py-2 rounded-xl shadow-lg border border-slate-200 text-xs flex items-center gap-3 z-10">
        <span className="flex items-center gap-1 font-medium text-slate-700">
          <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" /> Đón
        </span>
        {selectedBooking?.stops && selectedBooking.stops.length > 0 && (
          <span className="flex items-center gap-1 font-medium text-slate-700">
            <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" /> Điểm dừng (
            {selectedBooking.stops.length})
          </span>
        )}
        <span className="flex items-center gap-1 font-medium text-slate-700">
          <span className="w-3 h-3 rounded-full bg-red-600 inline-block" /> Đến
        </span>
        <span className="flex items-center gap-1 font-medium text-slate-700">
          <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" /> Tài xế online (
          {onlineDrivers.length})
        </span>
      </div>
    </div>
  )
}
