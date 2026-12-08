// Worker điều phối: thay cho việc phải gọi SQL bằng tay (DEMO_SCRIPT bước 4).
// Logic chấm điểm vẫn nằm trong Postgres (rank_drivers_for_booking), Node chỉ "bấm nút" đúng lúc.

export function formatError(err) {
  if (!err) return '';
  const msg = err.message || String(err);
  if (err.cause) {
    const causeMsg = err.cause.message || String(err.cause);
    return `${msg} (cause: ${causeMsg})`;
  }
  return msg;
}

export const DISPATCH_QUEUE_LIMIT = 100;
export const DEFAULT_DRIVER_STALE_MINUTES = 5;
export const DEFAULT_DRIVER_BUSY_STALE_MINUTES = 30;
export const DEFAULT_STALE_SWEEP_INTERVAL_MS = 30000;

const ACTIVE_BOOKING_STATUSES = ['accepted', 'arrived', 'in_progress'];
const ACTIVE_MAINTENANCE_STAGES = ['accepted', 'arrived', 'picked_up', 'at_center', 'returning'];

export async function markStaleDriversOffline(
  admin,
  { staleMinutes, busyStaleMinutes = DEFAULT_DRIVER_BUSY_STALE_MINUTES, log = console, nowMs = Date.now() } = {},
) {
  if (!admin || typeof admin.from !== 'function') {
    return { count: 0, error: null };
  }

  const parsedEnv = Number(process.env.DRIVER_STALE_MINUTES);
  const timeoutMinutes =
    Number(staleMinutes) > 0
      ? Number(staleMinutes)
      : parsedEnv > 0
        ? parsedEnv
        : DEFAULT_DRIVER_STALE_MINUTES;
  const busyTimeoutMinutes =
    Number(busyStaleMinutes) > 0
      ? Math.max(Number(busyStaleMinutes), timeoutMinutes)
      : Math.max(DEFAULT_DRIVER_BUSY_STALE_MINUTES, timeoutMinutes);

  const { data: onlineRows, error: selectError } = await admin
    .from('drivers')
    .select('id, location_updated_at, updated_at')
    .eq('is_online', true);

  if (selectError) return { count: 0, error: selectError };
  if (!onlineRows?.length) return { count: 0, error: null };

  const cutoffMs = nowMs - timeoutMinutes * 60 * 1000;
  const busyCutoffMs = nowMs - busyTimeoutMinutes * 60 * 1000;

  const staleDrivers = onlineRows
    .map((row) => {
      const lastSeen = row.location_updated_at || row.updated_at;
      const ts = lastSeen ? new Date(lastSeen).getTime() : NaN;
      return { id: row.id, ts };
    })
    .filter(({ ts }) => Number.isNaN(ts) || ts < cutoffMs);

  if (!staleDrivers.length) return { count: 0, error: null };

  const staleIds = staleDrivers.map((d) => d.id);
  const [busyBookingsRes, busyMaintRes] = await Promise.all([
    admin.from('bookings').select('driver_id').in('driver_id', staleIds).in('status', ACTIVE_BOOKING_STATUSES),
    admin
      .from('maintenance_appointments')
      .select('driver_id')
      .in('driver_id', staleIds)
      .in('driver_stage', ACTIVE_MAINTENANCE_STAGES),
  ]);

  if (busyBookingsRes.error) return { count: 0, error: busyBookingsRes.error };
  if (busyMaintRes.error) return { count: 0, error: busyMaintRes.error };

  const busyIds = new Set([
    ...(busyBookingsRes.data ?? []).map((r) => r.driver_id),
    ...(busyMaintRes.data ?? []).map((r) => r.driver_id),
  ]);

  // Chỉ giữ lại tài xế đang bận cuốc nếu vẫn còn tín hiệu trong giới hạn cứng (30 phút); quá 30 phút cũng tắt offline.
  const toOfflineIds = staleDrivers
    .filter(({ id, ts }) => !busyIds.has(id) || Number.isNaN(ts) || ts < busyCutoffMs)
    .map((d) => d.id);
  if (!toOfflineIds.length) return { count: 0, error: null };

  const { error: updateError } = await admin
    .from('drivers')
    .update({ is_online: false })
    .in('id', toOfflineIds);

  if (updateError) return { count: 0, error: updateError };

  log.info?.(`Đã tự động đặt offline ${toOfflineIds.length} tài xế không hoạt động quá hạn (${timeoutMinutes}p rảnh / ${busyTimeoutMinutes}p bận)`);
  return { count: toOfflineIds.length, error: null };
}

function isMissingRpcError(err, fnName) {
  if (!err) return false;
  if (err.code === 'PGRST202') return true;
  const msg = formatError(err);
  return msg.includes('Could not find the function') && msg.includes(fnName);
}

export function startDispatchWorker(
  admin,
  {
    intervalMs = 5000,
    log = console,
    autoStart = true,
    queueLimit = DISPATCH_QUEUE_LIMIT,
    staleMinutes,
    staleSweepIntervalMs = DEFAULT_STALE_SWEEP_INTERVAL_MS,
  } = {},
) {
  let running = false;
  let lastTickError = null;
  let lastExpireError = null;
  let lastCancelError = null;
  let lastStaleSweepAt = 0;
  let lastStaleSweepError = null;

  async function tick() {
    if (running) return;
    running = true;
    try {
      // 0. Tự động chuyển tài xế treo online (quá hạn heartbeat và không bận cuốc/bảo dưỡng) sang offline
      const now = Date.now();
      if (typeof admin?.from === 'function' && now - lastStaleSweepAt >= staleSweepIntervalMs) {
        lastStaleSweepAt = now;
        const { error: staleError } = await markStaleDriversOffline(admin, {
          staleMinutes,
          log,
          nowMs: now,
        });
        if (staleError) {
          const msg = formatError(staleError);
          if (msg !== lastStaleSweepError) {
            lastStaleSweepError = msg;
            log.warn('markStaleDriversOffline lỗi:', msg);
          }
        } else {
          lastStaleSweepError = null;
        }
      }
      // 1. Quét dọn các lời mời quá hạn sang 'expired' (029 expire_stale_offers hoặc fallback 010 expire_offers)
      let { error: expireError } = await admin.rpc('expire_stale_offers');
      if (isMissingRpcError(expireError, 'expire_stale_offers')) {
        ({ error: expireError } = await admin.rpc('expire_offers'));
      }
      if (expireError) {
        const msg = formatError(expireError);
        if (msg !== lastExpireError) {
          lastExpireError = msg;
          log.warn('expire_stale_offers lỗi (cần chạy migration 029 hoặc 010):', msg);
        }
      } else {
        lastExpireError = null;
      }

      // 2. Tự hủy các chuyến pending quá hạn không tìm được tài xế (migration 021/027)
      const { data: cancelledCount, error: cancelError } = await admin.rpc('cancel_unmatched_bookings');
      if (cancelError) {
        const msg = formatError(cancelError);
        if (msg !== lastCancelError) {
          lastCancelError = msg;
          log.warn('cancel_unmatched_bookings lỗi (cần chạy migration 013):', msg);
        }
      } else {
        lastCancelError = null;
        if (cancelledCount > 0) {
          log.info(`Đã tự động hủy ${cancelledCount} chuyến pending quá hạn`);
        }
      }

      const { data: queue, error } = await admin.rpc('dispatch_candidate_bookings', { p_limit: queueLimit });
      if (isMissingRpcError(error, 'dispatch_candidate_bookings')) {
        const { error: dueError } = await admin.rpc('dispatch_due_bookings');
        if (dueError) throw dueError;
      } else if (error) {
        throw error;
      } else {
        for (const row of queue ?? []) {
          const bookingId = row.booking_id;
          const { data: offerId, error: e2 } = await admin.rpc('offer_booking_to_best_driver', { p_booking: bookingId });
          if (e2) log.error('offer lỗi', bookingId, formatError(e2));
          else if (offerId) log.info('đã mời tài xế cho chuyến', bookingId);
        }
      }

      // Tick thành công trọn vẹn: reset tracking lỗi để bắt lỗi mới nếu sau này xảy ra
      lastTickError = null;
    } catch (e) {
      const errStr = formatError(e);
      if (errStr !== lastTickError) {
        lastTickError = errStr;
        log.error('dispatch tick lỗi:', errStr);
      }
    } finally {
      running = false;
    }
  }

  const t = autoStart && intervalMs > 0 ? setInterval(tick, intervalMs) : null;
  return { tick, stop: () => { if (t) clearInterval(t); } };
}
