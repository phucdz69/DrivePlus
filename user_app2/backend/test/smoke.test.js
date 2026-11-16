import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

test('smoke test các endpoint app.js', async () => {
  const mockAdmin = {
    auth: {
      getUser: async (token) => {
        if (token === 'valid-token') {
          return { data: { user: { id: 'user-1' } }, error: null };
        }
        return { data: { user: null }, error: new Error('invalid') };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { role: 'user' } }),
        }),
      }),
    }),
  };

  const mockGoong = {
    autocomplete: async (input) => ({ predictions: [{ description: input }], status: 'OK' }),
    detail: async () => ({ result: {} }),
    direction: async () => ({ routes: [] }),
  };

  const app = createApp({
    cfg: { supabaseUrl: 'http://localhost:54321', anonKey: 'anon', serviceKey: 'service' },
    admin: mockAdmin,
    goong: mockGoong,
  });

  const { server, url, close } = await startServer(app);

  try {
    // 1. /health
    const resHealth = await fetch(`${url}/health`);
    assert.equal(resHealth.status, 200);
    const dataHealth = await resHealth.json();
    assert.deepEqual(dataHealth, { ok: true });

    // 2. /maps/autocomplete không có token -> 401 Thiếu token
    const resNoToken = await fetch(`${url}/maps/autocomplete?input=hanoi`);
    assert.equal(resNoToken.status, 401);
    const dataNoToken = await resNoToken.json();
    assert.deepEqual(dataNoToken, { error: 'Thiếu token' });

    // 3. /maps/autocomplete token sai -> 401 Token không hợp lệ
    const resBadToken = await fetch(`${url}/maps/autocomplete?input=hanoi`, {
      headers: { Authorization: 'Bearer bad-token' },
    });
    assert.equal(resBadToken.status, 401);
    const dataBadToken = await resBadToken.json();
    assert.deepEqual(dataBadToken, { error: 'Token không hợp lệ' });

    // 4. /maps/autocomplete có token hợp lệ -> 200
    const resValid = await fetch(`${url}/maps/autocomplete?input=hanoi`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    assert.equal(resValid.status, 200);
    const dataValid = await resValid.json();
    assert.equal(dataValid.status, 'OK');
    assert.equal(dataValid.predictions[0].description, 'hanoi');

    // 5. /maps/direction khi Goong lỗi -> 502
    mockGoong.direction = async () => { throw new Error('Goong 403'); };
    const resGoongErr = await fetch(`${url}/maps/direction?origin=1,1&destination=2,2`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    assert.equal(resGoongErr.status, 502);
    const dataGoongErr = await resGoongErr.json();
    assert.equal(dataGoongErr.error, 'Goong 403');
  } finally {
    await close();
  }
});

