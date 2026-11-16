import test from 'node:test';
import assert from 'node:assert/strict';
import { formatError, startDispatchWorker } from '../src/services/dispatch.js';

const makeLog = () => {
  const logs = [];
  return {
    logs,
    log: {
      error: (...args) => logs.push({ level: 'error', text: args.join(' ') }),
      warn: (...args) => logs.push({ level: 'warn', text: args.join(' ') }),
      info: (...args) => logs.push({ level: 'info', text: args.join(' ') }),
    },
  };
};

test('formatError in đúng message và error.cause', () => {
  const errNoCause = new Error('fetch failed');
  assert.equal(formatError(errNoCause), 'fetch failed');

  const causeErr = new Error('connect ECONNREFUSED 127.0.0.1:54321');
  const errWithCause = new Error('fetch failed', { cause: causeErr });
  assert.equal(formatError(errWithCause), 'fetch failed (cause: connect ECONNREFUSED 127.0.0.1:54321)');

  const errWithStringCause = new Error('Network timeout', { cause: 'ETIMEDOUT' });
  assert.equal(formatError(errWithStringCause), 'Network timeout (cause: ETIMEDOUT)');
});

test('startDispatchWorker gọi expire_offers, dispatch_due_bookings, cancel_unmatched_bookings đúng thứ tự', async () => {
  const rpcCalls = [];
  const mockAdmin = {
    rpc: async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'cancel_unmatched_bookings') return { data: 1, error: null };
      return { data: null, error: null };
    },
  };
  const { logs, log } = makeLog();

  const worker = startDispatchWorker(mockAdmin, { intervalMs: 999999, log });
  await worker.tick();

  assert.deepEqual(rpcCalls.map((c) => c.fn), ['expire_offers', 'dispatch_due_bookings', 'cancel_unmatched_bookings']);
  const infoLogs = logs.filter((l) => l.level === 'info');
  assert.equal(infoLogs.length, 1);
  assert.match(infoLogs[0].text, /Đã tự động hủy 1 chuyến pending quá hạn/);

  worker.stop();
});

test('startDispatchWorker chỉ log lỗi lần đầu và khi lỗi đổi, không spam', async () => {
  const { logs, log } = makeLog();
  let cancelErrMessage = 'Could not find the function public.cancel_unmatched_bookings';
  const mockAdmin = {
    rpc: async (fn) => {
      if (fn === 'cancel_unmatched_bookings') return { data: null, error: new Error(cancelErrMessage) };
      return { data: null, error: null };
    },
  };

  const worker = startDispatchWorker(mockAdmin, { intervalMs: 999999, log });

  await worker.tick();
  assert.equal(logs.length, 1);
  assert.match(logs[0].text, /cancel_unmatched_bookings lỗi \(cần chạy migration 021\)/);

  await worker.tick();
  await worker.tick();
  assert.equal(logs.length, 1);

  cancelErrMessage = 'connection timeout';
  await worker.tick();
  assert.equal(logs.length, 2);
  assert.match(logs[1].text, /connection timeout/);

  worker.stop();
});

test('startDispatchWorker: một RPC ném lỗi mạng không chặn các RPC sau', async () => {
  const { logs, log } = makeLog();
  const rpcCalls = [];
  const mockAdmin = {
    rpc: async (fn) => {
      rpcCalls.push(fn);
      if (fn === 'expire_offers') throw new Error('fetch failed', { cause: 'ECONNREFUSED' });
      return { data: 0, error: null };
    },
  };

  const worker = startDispatchWorker(mockAdmin, { intervalMs: 999999, log });
  await worker.tick();

  assert.deepEqual(rpcCalls, ['expire_offers', 'dispatch_due_bookings', 'cancel_unmatched_bookings']);
  assert.equal(logs.length, 1);
  assert.match(logs[0].text, /expire_offers lỗi .*fetch failed \(cause: ECONNREFUSED\)/);

  worker.stop();
});

test('startDispatchWorker với autoStart: false cho phép gọi tick() thủ công mà không bật timer', async () => {
  let tickCount = 0;
  const mockAdmin = {
    rpc: async (fn) => {
      if (fn === 'expire_offers') tickCount++;
      return { data: 0, error: null };
    },
  };

  const worker = startDispatchWorker(mockAdmin, { autoStart: false });
  assert.equal(tickCount, 0);

  await worker.tick();
  assert.equal(tickCount, 1);

  await worker.tick();
  assert.equal(tickCount, 2);

  assert.doesNotThrow(() => worker.stop());
});
