import test from 'node:test';
import assert from 'node:assert/strict';
import { formatError, startDispatchWorker, DISPATCH_QUEUE_LIMIT } from '../src/services/dispatch.js';

function makeLog() {
  const logs = [];
  const push = (level) => (...args) => logs.push({ level, text: args.join(' ') });
  return { logs, log: { error: push('error'), warn: push('warn'), info: push('info') } };
}

function makeAdmin(handlers) {
  const rpcCalls = [];
  return {
    rpcCalls,
    rpc: async (fn, params) => {
      rpcCalls.push({ fn, params });
      const handler = handlers[fn];
      if (!handler) return { data: null, error: null };
      return handler(params);
    },
  };
}

test('formatError in đúng message và error.cause', () => {
  assert.equal(formatError(new Error('fetch failed')), 'fetch failed');

  const causeErr = new Error('connect ECONNREFUSED 127.0.0.1:54321');
  const errWithCause = new Error('fetch failed', { cause: causeErr });
  assert.equal(formatError(errWithCause), 'fetch failed (cause: connect ECONNREFUSED 127.0.0.1:54321)');

  const errWithStringCause = new Error('Network timeout', { cause: 'ETIMEDOUT' });
  assert.equal(formatError(errWithStringCause), 'Network timeout (cause: ETIMEDOUT)');
});

test('startDispatchWorker chỉ log lỗi lần đầu và khi lỗi đổi, không spam', async () => {
  const { logs, log } = makeLog();
  let failCount = 0;
  const admin = makeAdmin({
    expire_stale_offers: () => ({ error: null }),
    cancel_unmatched_bookings: () => ({ data: 0, error: null }),
    dispatch_candidate_bookings: async () => {
      failCount++;
      if (failCount <= 3) throw new Error('fetch failed', { cause: 'ECONNREFUSED' });
      throw new Error('timeout', { cause: 'ETIMEDOUT' });
    },
  });

  const worker = startDispatchWorker(admin, { intervalMs: 999999, log });

  await worker.tick();
  assert.equal(logs.length, 1);
  assert.match(logs[0].text, /fetch failed \(cause: ECONNREFUSED\)/);

  await worker.tick();
  await worker.tick();
  assert.equal(logs.length, 1);

  await worker.tick();
  assert.equal(logs.length, 2);
  assert.match(logs[1].text, /timeout \(cause: ETIMEDOUT\)/);

  worker.stop();
});

test('startDispatchWorker gọi expire, cancel, lấy hàng chờ rồi mời tài xế đúng thứ tự', async () => {
  const { logs, log } = makeLog();
  const admin = makeAdmin({
    expire_stale_offers: () => ({ data: 2, error: null }),
    cancel_unmatched_bookings: () => ({ data: 1, error: null }),
    dispatch_candidate_bookings: () => ({ data: [{ booking_id: 'booking-uuid-123' }], error: null }),
    offer_booking_to_best_driver: () => ({ data: 'offer-uuid-1', error: null }),
  });

  const worker = startDispatchWorker(admin, { intervalMs: 999999, log });
  await worker.tick();

  assert.deepEqual(
    admin.rpcCalls.map((c) => c.fn),
    ['expire_stale_offers', 'cancel_unmatched_bookings', 'dispatch_candidate_bookings', 'offer_booking_to_best_driver']
  );
  assert.deepEqual(admin.rpcCalls[2].params, { p_limit: DISPATCH_QUEUE_LIMIT });
  assert.deepEqual(admin.rpcCalls[3].params, { p_booking: 'booking-uuid-123' });

  const infoLogs = logs.filter((l) => l.level === 'info');
  assert.equal(infoLogs.length, 2);
  assert.match(infoLogs[0].text, /Đã tự động hủy 1 chuyến pending quá hạn/);
  assert.match(infoLogs[1].text, /đã mời tài xế cho chuyến booking-uuid-123/);

  worker.stop();
});

test('startDispatchWorker mời theo đúng thứ tự FIFO trả về từ hàng chờ và không bỏ sót chuyến nào', async () => {
  const { log } = makeLog();
  const queue = [{ booking_id: 'old-1' }, { booking_id: 'mid-2' }, { booking_id: 'new-3' }];
  const admin = makeAdmin({
    dispatch_candidate_bookings: () => ({ data: queue, error: null }),
    offer_booking_to_best_driver: ({ p_booking }) => ({
      data: p_booking === 'mid-2' ? null : `offer-${p_booking}`,
      error: null,
    }),
  });

  const worker = startDispatchWorker(admin, { intervalMs: 999999, log, queueLimit: 7 });
  await worker.tick();

  const offered = admin.rpcCalls.filter((c) => c.fn === 'offer_booking_to_best_driver').map((c) => c.params.p_booking);
  assert.deepEqual(offered, ['old-1', 'mid-2', 'new-3']);
  assert.equal(admin.rpcCalls.find((c) => c.fn === 'dispatch_candidate_bookings').params.p_limit, 7);

  worker.stop();
});

test('startDispatchWorker cảnh báo cancel_unmatched_bookings lỗi một lần (chống spam)', async () => {
  const { logs, log } = makeLog();
  let cancelErrMessage = 'Could not find the function public.cancel_unmatched_bookings';
  const admin = makeAdmin({
    expire_stale_offers: () => ({ error: null }),
    cancel_unmatched_bookings: () => ({ data: null, error: new Error(cancelErrMessage) }),
    dispatch_candidate_bookings: () => ({ data: [], error: null }),
  });

  const worker = startDispatchWorker(admin, { intervalMs: 999999, log });

  await worker.tick();
  const warnLogs1 = logs.filter((l) => l.level === 'warn');
  assert.equal(warnLogs1.length, 1);
  assert.match(warnLogs1[0].text, /cancel_unmatched_bookings lỗi \(cần chạy migration 013\)/);

  await worker.tick();
  await worker.tick();
  assert.equal(logs.filter((l) => l.level === 'warn').length, 1);

  cancelErrMessage = 'connection timeout';
  await worker.tick();
  const warnLogs3 = logs.filter((l) => l.level === 'warn');
  assert.equal(warnLogs3.length, 2);
  assert.match(warnLogs3[1].text, /connection timeout/);

  worker.stop();
});

test('startDispatchWorker với autoStart: false cho phép gọi tick() thủ công mà không bật timer', async () => {
  let tickCount = 0;
  const admin = makeAdmin({
    dispatch_candidate_bookings: () => {
      tickCount++;
      return { data: [], error: null };
    },
  });

  const worker = startDispatchWorker(admin, { autoStart: false });
  assert.equal(tickCount, 0);

  await worker.tick();
  assert.equal(tickCount, 1);

  await worker.tick();
  assert.equal(tickCount, 2);

  assert.doesNotThrow(() => worker.stop());
});

test('startDispatchWorker fallback sang expire_offers và dispatch_due_bookings khi thiếu RPC mới (PGRST202)', async () => {
  const { logs, log } = makeLog();
  const admin = makeAdmin({
    expire_stale_offers: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.expire_stale_offers' } }),
    expire_offers: () => ({ data: null, error: null }),
    cancel_unmatched_bookings: () => ({ data: 0, error: null }),
    dispatch_candidate_bookings: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.dispatch_candidate_bookings' } }),
    dispatch_due_bookings: () => ({ data: null, error: null }),
  });

  const worker = startDispatchWorker(admin, { autoStart: false, log });
  await worker.tick();

  assert.deepEqual(
    admin.rpcCalls.map((c) => c.fn),
    ['expire_stale_offers', 'expire_offers', 'cancel_unmatched_bookings', 'dispatch_candidate_bookings', 'dispatch_due_bookings']
  );
  assert.equal(logs.filter((l) => l.level === 'warn' || l.level === 'error').length, 0);
  worker.stop();
});
