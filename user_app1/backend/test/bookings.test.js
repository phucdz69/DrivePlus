import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DEFAULT_RULES, DEFAULT_SURGES, DEFAULT_HIRE_RULE } from '../src/services/pricing.js';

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

test('POST /bookings - Validation, Pricing, Admin client & Trigger handling', async (t) => {
  let lastInsertedRow = null;
  let insertErrorToThrow = null;

  const mockAdmin = {
    auth: {
      getUser: async (token) => {
        if (token === 'customer-token') {
          return { data: { user: { id: 'cust-uuid-456' } }, error: null };
        }
        return { data: { user: null }, error: new Error('invalid token') };
      },
    },
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({ data: { role: 'user' } }),
            }),
          }),
        };
      }
      if (table === 'pricing_rules') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                DEFAULT_RULES['4seats'],
                DEFAULT_RULES['7seats'],
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'pricing_surges') {
        return {
          select: () => ({
            eq: async () => ({
              data: DEFAULT_SURGES.map((s) => ({ ...s, is_active: false })), // tắt surge để test giá chuẩn
              error: null,
            }),
          }),
        };
      }
      if (table === 'hire_pricing_rules') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: DEFAULT_HIRE_RULE,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'bookings') {
        return {
          insert: (row) => {
            lastInsertedRow = row;
            return {
              select: () => ({
                single: async () => {
                  if (insertErrorToThrow) {
                    return { data: null, error: insertErrorToThrow };
                  }
                  return {
                    data: {
                      id: 'booking-test-uuid',
                      ...row,
                      created_at: new Date().toISOString(),
                    },
                    error: null,
                  };
                },
              }),
            };
          },
        };
      }
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }),
      };
    },
  };

  let mockGoongDirectionResult = {
    routes: [
      {
        legs: [
          {
            distance: { value: 10000 }, // 10 km
            duration: { value: 1200 },  // 20 phút
          },
        ],
      },
    ],
  };

  const mockGoong = {
    autocomplete: async () => ({ predictions: [] }),
    detail: async () => ({ result: {} }),
    direction: async () => mockGoongDirectionResult,
  };

  const app = createApp({
    cfg: {
      supabaseUrl: 'http://localhost:54321',
      anonKey: 'anon',
      serviceKey: 'service',
    },
    admin: mockAdmin,
    goong: mockGoong,
  });

  const { server, url, close } = await startServer(app);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer customer-token',
  };

  try {
    await t.test('1. Thiếu token xác thực -> 401', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 401);
      const data = await res.json();
      assert.equal(data.error, 'Thiếu token');
    });

    await t.test('2. service_type không hợp lệ -> 400', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'flying_saucer',
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Loại dịch vụ không hợp lệ/);
    });

    await t.test('3. Tọa độ điểm đón ngoài Việt Nam -> 400', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Tokyo, Japan',
          pickup_lat: 35.6762,
          pickup_lng: 139.6503,
          dropoff_address: 'Hà Nội',
          dropoff_lat: 21.0285,
          dropoff_lng: 105.8542,
          car_type: '4seats',
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Tọa độ điểm đón không hợp lệ/);
    });

    await t.test('4. Thiếu địa chỉ điểm đến -> 400', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Hoàn Kiếm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: '',
          dropoff_lat: 21.03,
          dropoff_lng: 105.85,
          car_type: '4seats',
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error, 'Thiếu địa chỉ điểm đến');
    });

    await t.test('5. Phương thức thanh toán không hợp lệ -> 400', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Sân bay Nội Bài',
          dropoff_lat: 21.2187,
          dropoff_lng: 105.8042,
          car_type: '4seats',
          payment_method: 'crypto',
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Phương thức thanh toán không hợp lệ/);
    });

    await t.test('6. Thiếu car_type cho dịch vụ car -> 400', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Thiếu loại xe/);
    });

    await t.test('7. Thuê tài xế: hours < 0.5h hoặc không phải bội số 0.5h -> 400', async () => {
      // 0.25h < 0.5h
      const res1 = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Hồ Tây',
          dropoff_lat: 21.05,
          dropoff_lng: 105.82,
          hours: 0.25,
        }),
      });
      assert.notEqual(res1.status, 500, 'Không được trả về 500');
      assert.equal(res1.status, 400);
      const data1 = await res1.json();
      assert.match(data1.error, /Số giờ thuê tối thiểu là 0.5/);

      // 0.7h không phải bội số của 0.5h
      const res2 = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Hồ Tây',
          dropoff_lat: 21.05,
          dropoff_lng: 105.82,
          hours: 0.7,
        }),
      });
      assert.notEqual(res2.status, 500, 'Không được trả về 500');
      assert.equal(res2.status, 400);
      const data2 = await res2.json();
      assert.match(data2.error, /bội số/);
    });

    await t.test('7b. Thuê tài xế: hours > 24 giờ -> 400 "Thời gian thuê tối đa 24 giờ"', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Hồ Tây',
          dropoff_lat: 21.05,
          dropoff_lng: 105.82,
          hours: 24.5,
        }),
      });
      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error, 'Thời gian thuê tối đa 24 giờ');
    });

    await t.test('7c. Validate scheduled_at: không hợp lệ, sớm hơn 5 phút, hoặc xa hơn 30 ngày -> 400', async () => {
      // Ngày không hợp lệ
      const resInvalid = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          scheduled_at: 'not-a-valid-date',
        }),
      });
      assert.notEqual(resInvalid.status, 500, 'Không được trả về 500');
      assert.equal(resInvalid.status, 400);
      const dataInvalid = await resInvalid.json();
      assert.equal(dataInvalid.error, 'Thời gian đặt chuyến không hợp lệ');

      // Sớm hơn hiện tại 10 phút (> 5 phút)
      const pastDate = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const resPast = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          scheduled_at: pastDate,
        }),
      });
      assert.notEqual(resPast.status, 500, 'Không được trả về 500');
      assert.equal(resPast.status, 400);
      const dataPast = await resPast.json();
      assert.match(dataPast.error, /không được sớm hơn hiện tại quá 5 phút/);

      // Xa hơn hiện tại 35 ngày (> 30 ngày)
      const futureDate = new Date(Date.now() + 35 * 24 * 60 * 60 * 1000).toISOString();
      const resFuture = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          scheduled_at: futureDate,
        }),
      });
      assert.notEqual(resFuture.status, 500, 'Không được trả về 500');
      assert.equal(resFuture.status, 400);
      const dataFuture = await resFuture.json();
      assert.match(dataFuture.error, /không được xa quá 30 ngày/);
    });

    await t.test('7d. Validate startAt cho thuê tài xế: sớm hơn 5 phút hoặc xa hơn 30 ngày -> 400', async () => {
      const pastDate = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const resPast = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Hồ Gươm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Hồ Tây',
          dropoff_lat: 21.05,
          dropoff_lng: 105.82,
          hours: 2,
          startAt: pastDate,
        }),
      });
      assert.notEqual(resPast.status, 500, 'Không được trả về 500');
      assert.equal(resPast.status, 400);
      const dataPast = await resPast.json();
      assert.match(dataPast.error, /không được sớm hơn hiện tại quá 5 phút/);
    });

    await t.test('8. Tạo chuyến đi car: tự tính giá Goong (10km = 155.000), ghi đè giá/status/customer_id client gửi, insert qua admin', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Hoàn Kiếm, Hà Nội',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam Landmark 72',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          payment_method: 'cash',
          note: 'Đón ở sảnh A',
          // Client cố tình can thiệp:
          customer_id: 'hacker-user-id',
          user_id: 'hacker-user-id',
          status: 'completed',
          driver_id: 'fake-driver-id',
          estimated_price: 1000,
          details: {
            hacker_key: 'malicious',
            bulky_luggage: true,
          },
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 201);
      const created = await res.json();
      assert.equal(created.id, 'booking-test-uuid');

      // Kiểm tra bản ghi thực tế được gửi vào database qua admin client:
      assert.equal(lastInsertedRow.user_id, 'cust-uuid-456'); // Lấy từ token, không bị can thiệp
      assert.equal(lastInsertedRow.status, 'pending');       // Luôn là pending
      assert.equal(lastInsertedRow.driver_id, undefined);     // Không cho client set driver_id
      assert.equal(lastInsertedRow.service_type, 'car');
      assert.equal(lastInsertedRow.car_type, '4seats');
      assert.equal(lastInsertedRow.distance_km, 10);
      assert.equal(lastInsertedRow.estimated_price, 155000); // 10km xe 4 chỗ = 155.000đ (không surge)
      assert.equal(lastInsertedRow.payment_method, 'cash');
      assert.equal(lastInsertedRow.note, 'Đón ở sảnh A');

      // Kiểm tra details whitelist:
      assert.equal(lastInsertedRow.details.hacker_key, undefined); // Bị loại bỏ vì không trong whitelist
      assert.equal(lastInsertedRow.details.bulky_luggage, true);    // Thuộc whitelist
      assert.equal(lastInsertedRow.details.distance_km, 10);
      assert.equal(lastInsertedRow.details.multiplier, 1);
      assert.deepEqual(lastInsertedRow.details.surge_names, []);
    });

    await t.test('9. Tạo chuyến thuê tài xế (hire): tính theo calcHireFare (1.5h = 180.000đ), chuẩn hoá hire -> hire_driver', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Hồ Hoàn Kiếm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Hồ Tây',
          dropoff_lat: 21.05,
          dropoff_lng: 105.82,
          hours: 1.5,
          payment_method: 'cash',
          details: {
            mock_driver_id: 'd1',
            driver_name: 'Nguyễn Văn A',
            support: { alcohol: true, children: false, pregnant: false },
          },
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 201);
      assert.equal(lastInsertedRow.service_type, 'hire_driver'); // Chuẩn hoá sang hire_driver
      assert.equal(lastInsertedRow.estimated_price, 180000);     // 1.5h * 120.000 = 180.000đ
      assert.equal(lastInsertedRow.details.hours, 1.5);
      assert.equal(lastInsertedRow.details.driver_name, 'Nguyễn Văn A');
      assert.deepEqual(lastInsertedRow.details.support, { alcohol: true, children: false, pregnant: false });
    });

    await t.test('10. Tạo chuyến sân bay (airport): lưu thông tin sân bay vào details', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'airport',
          pickup_address: 'Khách sạn Metropole Hà Nội',
          pickup_lat: 21.025,
          pickup_lng: 105.856,
          dropoff_address: 'Sân bay Quốc tế Nội Bài',
          dropoff_lat: 21.2187,
          dropoff_lng: 105.8042,
          car_type: '7seats',
          payment_method: 'cash',
          details: {
            airport_code: 'HAN',
            airport_name: 'Nội Bài',
            airport_city: 'Hà Nội',
            direction: 'departure',
            flight_number: 'VN123',
            parking_fee_included: true,
          },
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 201);
      assert.equal(lastInsertedRow.service_type, 'airport');
      assert.equal(lastInsertedRow.car_type, '7seats');
      assert.equal(lastInsertedRow.details.airport_code, 'HAN');
      assert.equal(lastInsertedRow.details.flight_number, 'VN123');
      assert.equal(lastInsertedRow.details.parking_fee_included, true);
    });

    await t.test('11. Đặt chuyến bằng ví khi thiếu số dư -> trigger DB báo lỗi -> server trả 400 INSUFFICIENT_WALLET_BALANCE', async () => {
      insertErrorToThrow = {
        code: 'P0001',
        message: 'Số dư ví (0đ) không đủ để đặt chuyến (ước tính 155.000đ). Vui lòng nạp thêm tiền hoặc chọn thanh toán tiền mặt.',
        details: 'INSUFFICIENT_WALLET_BALANCE',
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Hoàn Kiếm',
          pickup_lat: 21.0285,
          pickup_lng: 105.8542,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          payment_method: 'wallet',
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INSUFFICIENT_WALLET_BALANCE');
      assert.match(data.error, /Số dư ví \(0đ\) không đủ/);
    });

    await t.test('12. POST /bookings/quote thành công -> trả 200, đúng giá (10km xe 4seats = 155.000đ), không 500', async () => {
      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: 21.0285, lng: 105.8542 },
          dropoff: { lat: 21.0167, lng: 105.7839 },
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.distanceKm, 10);
      assert.equal(data.fare, 155000);
      assert.equal(data.baseFare, 154500);
      assert.equal(data.multiplier, 1);
    });

    await t.test('13. POST /bookings/quote thiếu carType -> trả 400 (không phải 500)', async () => {
      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          pickup: { lat: 21.0285, lng: 105.8542 },
          dropoff: { lat: 21.0167, lng: 105.7839 },
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Thiếu loại xe/);
    });

    await t.test('14. POST /bookings/quote thiếu tọa độ và quãng đường -> trả 400 (không phải 500)', async () => {
      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Thiếu dữ liệu/);
    });

    await t.test('15. POST /bookings/quote-hire thành công -> trả 200, đúng giá (1.5h = 180.000đ), không 500', async () => {
      const res = await fetch(`${url}/bookings/quote-hire`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          hours: 1.5,
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.hours, 1.5);
      assert.equal(data.fare, 180000);
      assert.equal(data.baseFare, 180000);
    });

    await t.test('16. POST /bookings/quote-hire thiếu hoặc sai hours -> trả 400 (không phải 500)', async () => {
      const res = await fetch(`${url}/bookings/quote-hire`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          hours: 'invalid-hours',
        }),
      });

      assert.notEqual(res.status, 500, 'Không được trả về 500');
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Số giờ thuê không hợp lệ/);
    });
  } finally {
    await close();
  }
});
