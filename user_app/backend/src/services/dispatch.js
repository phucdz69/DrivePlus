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

function isMissingRpcError(err, fnName) {
  if (!err) return false;
  if (err.code === 'PGRST202') return true;
  const msg = formatError(err);
  return msg.includes('Could not find the function') && msg.includes(fnName);
}

export function startDispatchWorker(admin, { intervalMs = 5000, log = console, autoStart = true, queueLimit = DISPATCH_QUEUE_LIMIT } = {}) {
  let running = false;
  let lastTickError = null;
  let lastExpireError = null;
  let lastCancelError = null;

  async function tick() {
    if (running) return;
    running = true;
    try {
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
