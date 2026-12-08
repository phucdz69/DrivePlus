export const DRIVER_ONLINE_TIMEOUT_MINUTES = 5
export const DRIVER_ONLINE_TIMEOUT_MS = DRIVER_ONLINE_TIMEOUT_MINUTES * 60 * 1000
export const DRIVER_BUSY_ONLINE_TIMEOUT_MINUTES = 30
export const DRIVER_BUSY_ONLINE_TIMEOUT_MS = DRIVER_BUSY_ONLINE_TIMEOUT_MINUTES * 60 * 1000

export interface DriverPresenceInput {
  is_online?: boolean | null
  location_updated_at?: string | null
  is_busy?: boolean | null
}

/**
 * Tài xế chỉ được xem là đang Online thực tế khi bật nhận cuốc (`is_online`),
 * và có tín hiệu heartbeat trong vòng 5 phút gần nhất (hoặc 30 phút nếu đang có cuốc/đơn dở).
 */
export const isDriverEffectivelyOnline = (
  driver: DriverPresenceInput | null | undefined,
  nowMs = Date.now()
): boolean => {
  if (!driver?.is_online) return false
  if (!driver.location_updated_at) return false
  const updatedMs = new Date(driver.location_updated_at).getTime()
  if (Number.isNaN(updatedMs)) return false
  const maxAgeMs = driver.is_busy ? DRIVER_BUSY_ONLINE_TIMEOUT_MS : DRIVER_ONLINE_TIMEOUT_MS
  return nowMs - updatedMs <= maxAgeMs
}
