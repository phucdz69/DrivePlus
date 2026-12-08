import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DEFAULT_RULES, DEFAULT_SURGES } from '../src/services/pricing.js';

function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

function makeMockHarness({ existingActiveBookings = [], insertError = null, onDirection = null, insertDelayMs = 0 } = {}) {
  let goongCalls = 0;
  let insertCalls = 0;
  let nextExisting = existingActiveBookings;

  const mockAdmin = {
    auth: {
      getUser: async (token) => {
        if (token === 'user-a') return { data: { user: { id: 'user-a-uuid' } }, error: null };
        if (token === 'user-b') return { data: { user: { id: 'user-b-uuid' } }, error: null };
        return { data: { user: null }, error: new Error('invalid token') };
      },
    },
    from: (table) => {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'user' } }) }) }) };
      }
      if (table === 'pricing_rules') {
        return { select: () => ({ eq: async () => ({ data: [DEFAULT_RULES['4seats']], error: null }) }) };
      }
      if (table === 'pricing_surges') {
        return {
          select: () => ({
            eq: async () => ({ data: DEFAULT_SURGES.map((s) => ({ ...s, is_active: false })), error: null }),
          }),
        };
      }
      if (table === 'bookings') {
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                limit: async () => ({ data: nextExisting, error: null }),
              }),
            }),
          }),
          insert: (row) => ({
            select: () => ({
              single: async () => {
                insertCalls += 1;
                if (insertDelayMs > 0) await new Promise((r) => setTimeout(r, insertDelayMs));
                if (insertError) return { data: null, error: insertError };
                return { data: { id: `booking-${insertCalls}`, ...row, created_at: new Date().toISOString() }, error: null };
              },
            }),
          }),
        };
      }
      return { select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) };
    },
  };

  const mockGoong = {
    autocomplete: async () => ({ predictions: [{ description: 'Hà Nội' }], status: 'OK' }),
    detail: async () => ({ result: {} }),
    direction: async () => {
      goongCalls += 1;
      if (onDirection) await onDirection();
      return {
        routes: [{ overview_polyline: { points: 'poly' }, legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }],
      };
    },
  };

  return {
    mockAdmin,
    mockGoong,
    stats: () => ({ goongCalls, insertCalls }),
    setExisting: (rows) => {
      nextExisting = rows;
    },
  };
}

const VALID_BOOKING_BODY = {
  service_type: 'car',
  car_type: '4seats',
  pickup_address: 'Hồ Gươm, Hà Nội',
  pickup_lat: 21.0285,
  pickup_lng: 105.8542,
  dropoff_address: 'Bến xe Mỹ Đình, Hà Nội',
  dropoff_lat: 21.0284,
  dropoff_lng: 105.7785,
  payment_method: 'cash',
};

test('Chặn đặt cuốc mới khi tài khoản đã có chuyến đang chờ/đang chạy (409 ACTIVE_BOOKING_EXISTS)', async () => {
  const h = makeMockHarness({
    existingActiveBookings: [{ id: 'active-trip-1', status: 'pending', service_type: 'car' }],
  });
  const app = createApp({
    cfg: { supabaseUrl: 'http://localhost:54321', anonKey: 'anon', serviceKey: 'service', rateLimit: false },
    admin: h.mockAdmin,
    goong: h.mockGoong,
  });

  const { url, close } = await startServer(app);
  try {
    const res = await fetch(`${url}/bookings`, {
      method: 'POST',
      headers: { Authorization: 'Bearer user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BOOKING_BODY),
    });
    assert.equal(res.status, 409);
    const json = await res.json();
    assert.equal(json.code, 'ACTIVE_BOOKING_EXISTS');
    assert.equal(json.active_booking_id, 'active-trip-1');
    assert.equal(h.stats().goongCalls, 0);
    assert.equal(h.stats().insertCalls, 0);
  } finally {
    await close();
  }
});

test('Hai thiết bị cùng tài khoản bấm đặt xe đúng cùng lúc -> chỉ 1 thành công, 1 bị chặn 409 BOOKING_IN_PROGRESS', async () => {
  const h = makeMockHarness({ insertDelayMs: 60 });
  const app = createApp({
    cfg: { supabaseUrl: 'http://localhost:54321', anonKey: 'anon', serviceKey: 'service', rateLimit: false },
    admin: h.mockAdmin,
    goong: h.mockGoong,
  });

  const { url, close } = await startServer(app);
  try {
    const send = () =>
      fetch(`${url}/bookings`, {
        method: 'POST',
        headers: { Authorization: 'Bearer user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_BOOKING_BODY),
      });

    const [r1, r2] = await Promise.all([send(), send()]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const rejected = r1.status === 409 ? await r1.json() : await r2.json();
    assert.equal(rejected.code, 'BOOKING_IN_PROGRESS');
    assert.equal(h.stats().insertCalls, 1);
  } finally {
    await close();
  }
});

test('Rate limiter trên POST /bookings trả về 429 RATE_LIMITED kèm Retry-After khi spam vượt ngưỡng', async () => {
  const h = makeMockHarness();
  const app = createApp({
    cfg: {
      supabaseUrl: 'http://localhost:54321',
      anonKey: 'anon',
      serviceKey: 'service',
      rateLimits: { bookingsMax: 2, mapsMax: 2, windowMs: 60_000 },
    },
    admin: h.mockAdmin,
    goong: h.mockGoong,
  });

  const { url, close } = await startServer(app);
  try {
    const postBooking = (token) =>
      fetch(`${url}/bookings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_BOOKING_BODY),
      });

    const r1 = await postBooking('user-a');
    const r2 = await postBooking('user-a');
    const r3 = await postBooking('user-a');
    const otherUser = await postBooking('user-b');

    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get('retry-after')) >= 1);
    const json3 = await r3.json();
    assert.equal(json3.code, 'RATE_LIMITED');
    // User khác vẫn đặt bình thường (giới hạn độc lập theo userId)
    assert.equal(otherUser.status, 201);

    // Rate limit trên /maps/autocomplete
    const m1 = await fetch(`${url}/maps/autocomplete?input=hanoi`, { headers: { Authorization: 'Bearer user-a' } });
    const m2 = await fetch(`${url}/maps/autocomplete?input=hanoi`, { headers: { Authorization: 'Bearer user-a' } });
    const m3 = await fetch(`${url}/maps/autocomplete?input=hanoi`, { headers: { Authorization: 'Bearer user-a' } });
    assert.equal(m1.status, 200);
    assert.equal(m2.status, 200);
    assert.equal(m3.status, 429);
    const jm3 = await m3.json();
    assert.equal(jm3.code, 'RATE_LIMITED');
  } finally {
    await close();
  }
});

test('Bắt lỗi ACTIVE_BOOKING_EXISTS từ trigger DB và trả về 409', async () => {
  const h = makeMockHarness({
    insertError: { code: 'P0001', message: 'ACTIVE_BOOKING_EXISTS: Khách đang có cuốc chưa hoàn thành' },
  });
  const app = createApp({
    cfg: { supabaseUrl: 'http://localhost:54321', anonKey: 'anon', serviceKey: 'service', rateLimit: false },
    admin: h.mockAdmin,
    goong: h.mockGoong,
  });

  const { url, close } = await startServer(app);
  try {
    const res = await fetch(`${url}/bookings`, {
      method: 'POST',
      headers: { Authorization: 'Bearer user-a', 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BOOKING_BODY),
    });
    assert.equal(res.status, 409);
    const json = await res.json();
    assert.equal(json.code, 'ACTIVE_BOOKING_EXISTS');
  } finally {
    await close();
  }
});
