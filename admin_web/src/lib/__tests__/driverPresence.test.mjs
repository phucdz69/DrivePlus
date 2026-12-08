import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DRIVER_BUSY_ONLINE_TIMEOUT_MS,
  DRIVER_ONLINE_TIMEOUT_MS,
  isDriverEffectivelyOnline,
} from '../driverPresence.ts'

test('isDriverEffectivelyOnline trả về true khi bật online và vừa gửi heartbeat trong vòng 5 phút', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0)
  const fresh = new Date(now - 2 * 60 * 1000).toISOString()
  assert.equal(
    isDriverEffectivelyOnline({ is_online: true, location_updated_at: fresh, is_busy: false }, now),
    true
  )
})

test('isDriverEffectivelyOnline trả về false khi mất tín hiệu quá 5 phút hoặc hàng tuần/tháng', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0)
  const sixMinAgo = new Date(now - DRIVER_ONLINE_TIMEOUT_MS - 60000).toISOString()
  const monthAgo = '2026-11-17T20:46:45.559+00:00'

  assert.equal(isDriverEffectivelyOnline({ is_online: true, location_updated_at: sixMinAgo }, now), false)
  assert.equal(isDriverEffectivelyOnline({ is_online: true, location_updated_at: monthAgo }, now), false)
  assert.equal(isDriverEffectivelyOnline({ is_online: true, location_updated_at: null }, now), false)
})

test('isDriverEffectivelyOnline giữ true khi đang bận cuốc trong 30 phút nhưng trả false nếu bỏ quên > 30 phút', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0)
  const fifteenMinAgo = new Date(now - 15 * 60 * 1000).toISOString()
  const fortyFiveMinAgo = new Date(now - DRIVER_BUSY_ONLINE_TIMEOUT_MS - 15 * 60 * 1000).toISOString()
  const monthAgo = '2026-11-17T20:46:45.559+00:00'

  assert.equal(
    isDriverEffectivelyOnline({ is_online: true, location_updated_at: fifteenMinAgo, is_busy: true }, now),
    true
  )
  assert.equal(
    isDriverEffectivelyOnline({ is_online: true, location_updated_at: fortyFiveMinAgo, is_busy: true }, now),
    false
  )
  assert.equal(
    isDriverEffectivelyOnline({ is_online: true, location_updated_at: monthAgo, is_busy: true }, now),
    false
  )
})

test('isDriverEffectivelyOnline trả về false nếu tài xế đã tắt is_online dù tọa độ còn mới', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0)
  const fresh = new Date(now - 10 * 1000).toISOString()
  assert.equal(isDriverEffectivelyOnline({ is_online: false, location_updated_at: fresh }, now), false)
})
