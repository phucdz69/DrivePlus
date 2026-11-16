// Worker điều phối: thay cho pg_cron trên Supabase gói Free.
// Logic chấm điểm và gửi lời mời nằm trong Postgres (dispatch_booking, user_app/supabase/migrations 010-018),
// Node chỉ "bấm nút" định kỳ. Khách đặt chuyến thì trigger bookings_dispatch_on_insert đã mời tài xế đầu tiên ngay.

export function formatError(err) {
  if (!err) return '';
  const msg = err.message || String(err);
  if (err.cause) {
    const causeMsg = err.cause.message || String(err.cause);
    return `${msg} (cause: ${causeMsg})`;
  }
  return msg;
}

// Thứ tự gọi trong mỗi tick:
// 1. expire_offers: lời mời quá 15 giây chuyển 'expired' rồi mời tài xế kế tiếp (010)
// 2. dispatch_due_bookings: mời tài xế cho chuyến pending chưa có lời mời, kể cả chuyến hẹn sắp đến giờ (010)
// 3. cancel_unmatched_bookings: tự hủy chuyến chờ quá 3 phút không ai nhận (021)
const JOBS = [
  { fn: 'expire_offers', migration: '010' },
  { fn: 'dispatch_due_bookings', migration: '010' },
  { fn: 'cancel_unmatched_bookings', migration: '021' },
];

export function startDispatchWorker(admin, { intervalMs = 5000, log = console, autoStart = true } = {}) {
  let running = false;
  const lastErrors = {};

  async function tick() {
    if (running) return;
    running = true;
    try {
      for (const job of JOBS) {
        let msg = null;
        let data = null;
        try {
          const res = await admin.rpc(job.fn);
          if (res.error) msg = formatError(res.error);
          data = res.data;
        } catch (e) {
          msg = formatError(e);
        }

        // Chỉ log lỗi lần đầu và khi lỗi đổi, tránh spam mỗi 5 giây
        if (msg) {
          if (msg !== lastErrors[job.fn]) {
            lastErrors[job.fn] = msg;
            log.warn(`${job.fn} lỗi (cần chạy migration ${job.migration}):`, msg);
          }
          continue;
        }
        lastErrors[job.fn] = null;

        if (job.fn === 'cancel_unmatched_bookings' && data > 0) {
          log.info(`Đã tự động hủy ${data} chuyến pending quá hạn`);
        }
      }
    } finally {
      running = false;
    }
  }

  const t = autoStart && intervalMs > 0 ? setInterval(tick, intervalMs) : null;
  return { tick, stop: () => { if (t) clearInterval(t); } };
}
