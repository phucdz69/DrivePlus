import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DEFAULT_RULES, DEFAULT_SURGES, DEFAULT_HIRE_RULE } from '../src/services/pricing.js';
import { MAX_STOPS } from '../src/routes/bookings.js';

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
                { ...DEFAULT_RULES['4seats'], stop_fee: 5000 },
                { ...DEFAULT_RULES['7seats'], stop_fee: 5000 },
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
        overview_polyline: { points: 'poly_default_10km' },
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
      rateLimit: false,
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

    // =========================================================================
    // Test cases điểm dừng (stops) - sử dụng hằng số MAX_STOPS
    // =========================================================================

    // Tọa độ dùng trong test stops (cách nhau đủ > 100m)
    const PICKUP_LAT = 21.0285;
    const PICKUP_LNG = 105.8542;
    const STOP1_LAT = 21.0320;  // ~385m từ pickup
    const STOP1_LNG = 105.8550;
    const DROPOFF_LAT = 21.0400; // ~480m từ stop1
    const DROPOFF_LNG = 105.8560;

    await t.test('S1. 0 điểm dừng: giá không đổi so với không truyền stops (hồi quy)', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Hoàn Kiếm',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Keangnam',
          dropoff_lat: 21.0167,
          dropoff_lng: 105.7839,
          car_type: '4seats',
          payment_method: 'cash',
          stops: [],
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(lastInsertedRow.estimated_price, 155000); // giá không đổi (10km = 155.000, stop_fee = 0)
      assert.deepEqual(lastInsertedRow.stops, []);
    });

    await t.test(`S2. 1 điểm dừng (MAX_STOPS=${MAX_STOPS}): giá = fare_chặng + 1*stop_fee`, async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      // Mock Goong trả 2 lần: chặng 1 = 5km, chặng 2 = 5km -> tổng 10km -> fare = 155.000
      // + 1 stop_fee (5.000) = 160.000
      let callCount = 0;
      mockGoong.direction = async () => {
        callCount++;
        return {
          routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }],
        };
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          payment_method: 'cash',
          stops: [
            { address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      // Reset mock về mặc định
      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      assert.equal(callCount, 2, 'Goong phải được gọi 2 lần (2 chặng)');
      assert.equal(lastInsertedRow.estimated_price, 160000); // 155.000 + 5.000 stop_fee
      assert.equal(lastInsertedRow.stops.length, 1);
      assert.equal(lastInsertedRow.stops[0].address, 'Điểm dừng 1');
      assert.equal(lastInsertedRow.stops[0].lat, STOP1_LAT);
      assert.equal(lastInsertedRow.stops[0].lng, STOP1_LNG);
      // Đảm bảo không có khóa lạ, chỉ giữ đúng 4 khóa address, lat, lng, type
      const stopKeys = Object.keys(lastInsertedRow.stops[0]);
      assert.deepEqual(stopKeys.sort(), ['address', 'lat', 'lng', 'type']);
    });

    await t.test(`S3. ${MAX_STOPS + 1} điểm dừng -> 400 STOPS_TOO_MANY`, async () => {
      const stops = [];
      for (let i = 0; i <= MAX_STOPS; i++) {
        stops.push({ address: `Điểm dừng ${i + 1}`, lat: 21.03 + i * 0.005, lng: 105.85 });
      }

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops,
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'STOPS_TOO_MANY');
      assert.match(data.error, new RegExp(`Tối đa ${MAX_STOPS} điểm dừng`));
    });

    await t.test('S4. Tọa độ điểm dừng ngoài Việt Nam -> 400 INVALID_STOP', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Keangnam',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Tokyo', lat: 35.6762, lng: 139.6503 },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_STOP');
      assert.match(data.error, /nằm ngoài phạm vi Việt Nam/);
    });

    await t.test('S5. Điểm dừng quá gần điểm liền kề (< 100m) -> 400 INVALID_STOP', async () => {
      // Dùng đúng tọa độ pickup để dừng quá gần pickup
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Hồ Gươm',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Keangnam',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            // Tọa độ này cách PICKUP chỉ ~10m (lat khác 0.00005 ≈ 5m)
            { address: 'Điểm dừng sát pickup', lat: PICKUP_LAT + 0.00005, lng: PICKUP_LNG },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_STOP');
      assert.match(data.error, /quá gần/);
    });

    await t.test('S6. Khóa lạ trong stop bị loại, chỉ giữ address/lat/lng', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      let callCount = 0;
      mockGoong.direction = async () => {
        callCount++;
        return { routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }] };
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            {
              address: 'Điểm dừng hợp lệ',
              lat: STOP1_LAT,
              lng: STOP1_LNG,
              hacker_key: 'malicious',  // phải bị loại
              price_override: 99999,     // phải bị loại
            },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      const stop = lastInsertedRow.stops[0];
      assert.equal(stop.address, 'Điểm dừng hợp lệ');
      assert.equal(stop.hacker_key, undefined, 'hacker_key phải bị loại');
      assert.equal(stop.price_override, undefined, 'price_override phải bị loại');
      assert.deepEqual(Object.keys(stop).sort(), ['address', 'lat', 'lng', 'type']);
    });

    await t.test('S7. address quá dài (> 200 ký tự) -> 400 INVALID_STOP', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'A'.repeat(201), lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_STOP');
      assert.match(data.error, /địa chỉ không hợp lệ/);
    });

    await t.test('S8. airport có stops -> 400 STOPS_NOT_SUPPORTED', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'airport',
          pickup_address: 'Khách sạn',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Sân bay Nội Bài',
          dropoff_lat: 21.2187,
          dropoff_lng: 105.8042,
          car_type: '4seats',
          stops: [
            { address: 'Điểm dừng', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'STOPS_NOT_SUPPORTED');
    });

    await t.test('S9. hire có stops -> 400 STOPS_NOT_SUPPORTED', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'hire',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          hours: 1,
          stops: [
            { address: 'Điểm dừng', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'STOPS_NOT_SUPPORTED');
    });

    await t.test('S10. Client gửi giá giả vẫn bị bỏ qua khi có stops', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      let goongCallCount = 0;
      mockGoong.direction = async () => {
        goongCallCount++;
        return { routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }] };
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          estimated_price: 1,   // giả mạo giá
          stops: [
            { address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      // Giá phải là server-computed: 10km (2*5km) -> 155.000 + 5.000 stop_fee = 160.000
      assert.equal(lastInsertedRow.estimated_price, 160000);
    });

    await t.test('S11. Payload insert chứa đúng stops đã làm sạch', async () => {
      lastInsertedRow = null;
      insertErrorToThrow = null;

      mockGoong.direction = async () => ({
        routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }],
      });

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            {
              address: '  Điểm dừng trim  ', // địa chỉ có khoảng trắng đầu/cuối
              lat: STOP1_LAT,
              lng: STOP1_LNG,
              extra_field: 'should_be_removed',
            },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      // Kiểm tra stops đã được ghi vào DB
      assert.ok(Array.isArray(lastInsertedRow.stops), 'stops phải là mảng');
      assert.equal(lastInsertedRow.stops.length, 1);
      assert.equal(lastInsertedRow.stops[0].address, 'Điểm dừng trim'); // đã trim
      assert.equal(lastInsertedRow.stops[0].extra_field, undefined); // đã loại
      assert.equal(lastInsertedRow.stops[0].lat, STOP1_LAT);
      assert.equal(lastInsertedRow.stops[0].lng, STOP1_LNG);
      // Không ghi stops vào details
      assert.equal(lastInsertedRow.details.stops, undefined, 'stops không được ghi vào details');
    });

    await t.test('S12. Quote có 1 điểm dừng: fare, stopsCount, stopFeeTotal, durationMin, duration_minutes đúng', async () => {
      // 2 chặng: mỗi chặng 5km, 600s (10 phút) -> tổng 10km, 20 phút
      // baseFare = 154.500, multiplier = 1, stopFeeTotal = 5.000 -> fare = round((154.500 + 5.000)/1000)*1000 = 160.000
      mockGoong.direction = async () => ({
        routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }],
      });

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          stops: [
            { address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.distanceKm, 10);
      assert.equal(data.durationMin, 20);
      assert.equal(data.duration_minutes, 20);
      assert.equal(data.stopsCount, 1);
      assert.equal(data.stopFeeTotal, 5000);
      assert.equal(data.fare, 160000);
    });

    await t.test(`S13. Quote có ${MAX_STOPS + 1} điểm dừng -> 400 STOPS_TOO_MANY`, async () => {
      const stops = [];
      for (let i = 0; i <= MAX_STOPS; i++) {
        stops.push({ address: `Điểm dừng ${i + 1}`, lat: 21.03 + i * 0.005, lng: 105.85 });
      }

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          stops,
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'STOPS_TOO_MANY');
      assert.match(data.error, new RegExp(`Tối đa ${MAX_STOPS} điểm dừng`));
    });

    await t.test('S14. POST /bookings khi một chặng Goong không có route -> 400 "Không tìm thấy tuyến đường hợp lệ giữa các điểm", không tạo booking', async () => {
      lastInsertedRow = null;
      let callIndex = 0;
      mockGoong.direction = async () => {
        callIndex++;
        if (callIndex === 2) {
          // Chặng thứ hai không có route
          return { routes: [] };
        }
        return { routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }] };
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error, 'Không tìm thấy tuyến đường hợp lệ giữa các điểm');
      assert.equal(lastInsertedRow, null, 'Không được tạo booking vào DB');
    });

    await t.test('S15. POST /bookings/quote khi một chặng Goong không có route -> 422 "Không tìm thấy tuyến đường hợp lệ giữa các điểm"', async () => {
      let callIndex = 0;
      mockGoong.direction = async () => {
        callIndex++;
        if (callIndex === 2) {
          return { routes: [] };
        }
        return { routes: [{ legs: [{ distance: { value: 5000 }, duration: { value: 600 } }] }] };
      };

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          distanceKm: 15, // fallback gửi kèm nhưng Goong đã chạy và thiếu chặng -> KHÔNG được fallback
          stops: [
            { address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 422);
      const data = await res.json();
      assert.equal(data.error, 'Không tìm thấy tuyến đường hợp lệ giữa các điểm');
    });

    await t.test('S16. Quote không điểm dừng: trả về routePolylines gồm 1 chuỗi polyline', async () => {
      mockGoong.direction = async () => ({
        routes: [
          {
            overview_polyline: { points: 'poly_leg_single' },
            legs: [{ distance: { value: 10000 }, duration: { value: 1200 } }],
          },
        ],
      });

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.routePolylines, ['poly_leg_single']);
    });

    await t.test('S17. Quote có 1 điểm dừng: trả về routePolylines gồm 2 chuỗi polyline theo đúng thứ tự chặng', async () => {
      let callCount = 0;
      mockGoong.direction = async (orig, dest) => {
        callCount++;
        return {
          routes: [
            {
              overview_polyline: { points: `poly_leg_${callCount}` },
              legs: [{ distance: { value: 5000 }, duration: { value: 600 } }],
            },
          ],
        };
      };

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          stops: [{ address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG }],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.routePolylines, ['poly_leg_1', 'poly_leg_2']);
    });

    await t.test('S18. Quote khi thiếu polyline ở bất kỳ chặng nào: trả về routePolylines là mảng rỗng', async () => {
      let callCount = 0;
      mockGoong.direction = async () => {
        callCount++;
        return {
          routes: [
            {
              // Chặng 2 không có overview_polyline.points
              overview_polyline: callCount === 1 ? { points: 'poly_leg_1' } : {},
              legs: [{ distance: { value: 5000 }, duration: { value: 600 } }],
            },
          ],
        };
      };

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          stops: [{ address: 'Điểm dừng 1', lat: STOP1_LAT, lng: STOP1_LNG }],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.routePolylines, []);
    });

    await t.test('S19. POST /bookings KHÔNG trả về routePolylines', async () => {
      mockGoong.direction = async () => ({
        routes: [
          {
            overview_polyline: { points: 'poly_do_not_leak_in_create' },
            legs: [{ distance: { value: 10000 }, duration: { value: 1200 } }],
          },
        ],
      });

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.routePolylines, undefined, 'POST /bookings không được trả về routePolylines');
    });

    await t.test('S20. 1 stop pickup và 1 stop dropoff: giá cộng 2 lần stop_fee, 3 lần gọi Goong, stops lưu đúng type và thứ tự', async () => {
      let callCount = 0;
      mockGoong.direction = async (orig, dest) => {
        callCount++;
        return {
          routes: [
            {
              overview_polyline: { points: `poly_3legs_${callCount}` },
              legs: [{ distance: { value: 5000 }, duration: { value: 600 } }],
            },
          ],
        };
      };

      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón chính',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến cuối',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm đón thêm', lat: STOP1_LAT, lng: STOP1_LNG, type: 'pickup' },
            { address: 'Điểm trả giữa đường', lat: 21.045, lng: 105.835, type: 'dropoff' },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 201);
      assert.equal(callCount, 3, 'Goong phải được gọi 3 lần cho 3 chặng');
      // 15km xe 4seats: 2km đầu 30.500 + 10km (3-12) * 15.500 + 3km (13-15) * 14.500 = 229.000 + 2 * 5.000 (phí 2 điểm dừng) = 239.000
      assert.equal(lastInsertedRow.estimated_price, 239000);
      assert.equal(lastInsertedRow.stops.length, 2);
      assert.equal(lastInsertedRow.stops[0].address, 'Điểm đón thêm');
      assert.equal(lastInsertedRow.stops[0].type, 'pickup');
      assert.equal(lastInsertedRow.stops[1].address, 'Điểm trả giữa đường');
      assert.equal(lastInsertedRow.stops[1].type, 'dropoff');
    });

    await t.test('S21. Thứ tự sai (dropoff rồi pickup) bị 400 INVALID_STOP "Điểm đón thêm phải đứng trước các điểm trả"', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm trả trước', lat: STOP1_LAT, lng: STOP1_LNG, type: 'dropoff' },
            { address: 'Điểm đón sau', lat: 21.045, lng: 105.835, type: 'pickup' },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_STOP');
      assert.match(data.error, /Điểm đón thêm phải đứng trước các điểm trả/);
    });

    await t.test('S22. 2 stop cùng loại pickup bị 400 STOPS_TOO_MANY', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm đón 1', lat: STOP1_LAT, lng: STOP1_LNG, type: 'pickup' },
            { address: 'Điểm đón 2', lat: 21.045, lng: 105.835, type: 'pickup' },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'STOPS_TOO_MANY');
      assert.match(data.error, /Tối đa 1 điểm đón thêm/);
    });

    await t.test('S23. Type lạ bị 400 INVALID_STOP', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm dừng', lat: STOP1_LAT, lng: STOP1_LNG, type: 'transit' },
          ],
        }),
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_STOP');
      assert.match(data.error, /loại điểm dừng không hợp lệ/);
    });

    await t.test('S24. Thiếu type được coi là dropoff', async () => {
      const res = await fetch(`${url}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          service_type: 'car',
          pickup_address: 'Điểm đón',
          pickup_lat: PICKUP_LAT,
          pickup_lng: PICKUP_LNG,
          dropoff_address: 'Điểm đến',
          dropoff_lat: DROPOFF_LAT,
          dropoff_lng: DROPOFF_LNG,
          car_type: '4seats',
          stops: [
            { address: 'Điểm dừng không type', lat: STOP1_LAT, lng: STOP1_LNG },
          ],
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(lastInsertedRow.stops[0].type, 'dropoff');
    });

    await t.test('S25. Quote trả 3 routePolylines đúng thứ tự khi có 2 stops', async () => {
      let callCount = 0;
      mockGoong.direction = async (orig, dest) => {
        callCount++;
        return {
          routes: [
            {
              overview_polyline: { points: `poly_quote_${callCount}` },
              legs: [{ distance: { value: 4000 }, duration: { value: 400 } }],
            },
          ],
        };
      };

      const res = await fetch(`${url}/bookings/quote`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          carType: '4seats',
          pickup: { lat: PICKUP_LAT, lng: PICKUP_LNG },
          dropoff: { lat: DROPOFF_LAT, lng: DROPOFF_LNG },
          stops: [
            { address: 'Điểm đón thêm', lat: STOP1_LAT, lng: STOP1_LNG, type: 'pickup' },
            { address: 'Điểm trả giữa đường', lat: 21.045, lng: 105.835, type: 'dropoff' },
          ],
        }),
      });

      mockGoong.direction = async () => mockGoongDirectionResult;

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.routePolylines, ['poly_quote_1', 'poly_quote_2', 'poly_quote_3']);
      assert.equal(data.stopsCount, 2);
      assert.equal(data.stopFeeTotal, 10000);
    });
  } finally {
    await close();
  }
});
