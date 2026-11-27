import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcFare,
  calcHireFare,
  calcHireTripFare,
  DEFAULT_RULES,
  DEFAULT_HIRE_RULE,
} from '../src/services/pricing.js';
import { loadConfig } from '../src/config.js';

// ============================================================================
// TESTS CHO calcFare (Quãng đường & Bậc giá)
// ============================================================================

test('10 km xe 4 chỗ (kỳ vọng 155.000 khi không surge)', () => {
  const result = calcFare(DEFAULT_RULES, 10, [], new Date('2026-10-23T05:00:00Z'), '4seats');
  // 2 km đầu = 30.500
  // 8 km tiếp theo (km 3-10 trong bậc 3-12) = 8 * 15.500 = 124.000
  // Tổng baseFare = 154.500
  // Làm tròn đến nghìn = 155.000
  assert.equal(result.baseFare, 154500);
  assert.equal(result.multiplier, 1);
  assert.equal(result.fare, 155000);
});

test('1 km xe 4 chỗ (giá tối thiểu 31.000 sau làm tròn)', () => {
  const result = calcFare(DEFAULT_RULES, 1, [], new Date('2026-10-23T05:00:00Z'), '4seats');
  // 1 km <= base_km (2 km) -> base_price = 30.500
  // min_fare = 30.500
  // Làm tròn đến nghìn: 30.500 / 1000 = 30.5 -> làm tròn thành 31.000
  assert.equal(result.baseFare, 30500);
  assert.equal(result.fare, 31000);
});

test('30 km xe 4 chỗ đi qua cả 3 bậc tính giá', () => {
  const result = calcFare(DEFAULT_RULES, 30, [], new Date('2026-10-23T05:00:00Z'), '4seats');
  // Bậc 1 (0-2 km): 30.500
  // Bậc 2 (3-12 km): 10 km * 15.500 = 155.000
  // Bậc 3 (13-25 km): 13 km * 14.500 = 188.500
  // Bậc 4 (26-30 km): 5 km * 12.500 = 62.500
  // Tổng baseFare = 30.500 + 155.000 + 188.500 + 62.500 = 436.500
  // Làm tròn đến nghìn: 436.500 -> 437.000
  assert.equal(result.baseFare, 436500);
  assert.equal(result.fare, 437000);
  assert.equal(result.breakdown.length, 4);
});

test('surge qua nửa đêm (22:00 -> 05:00)', () => {
  const nightSurge = {
    name: 'Ban đêm',
    multiplier: 1.15,
    start_time: '22:00',
    end_time: '05:00',
    is_active: true,
  };

  // Giờ đêm VN: 23:30 (UTC: 16:30)
  const timeNight = new Date('2026-10-23T16:30:00Z');
  const resNight = calcFare(DEFAULT_RULES, 10, [nightSurge], timeNight, '4seats');
  assert.equal(resNight.multiplier, 1.15);
  assert.deepEqual(resNight.surgeNames, ['Ban đêm']);
  // 154.500 * 1.15 = 177.675 -> làm tròn thành 178.000
  assert.equal(resNight.fare, 178000);

  // Rạng sáng VN: 02:30 (UTC: 19:30 ngày hôm trước)
  const timeEarlyMorning = new Date('2026-10-23T19:30:00Z');
  const resEarly = calcFare(DEFAULT_RULES, 10, [nightSurge], timeEarlyMorning, '4seats');
  assert.equal(resEarly.multiplier, 1.15);

  // Giờ trưa VN: 12:00 (UTC: 05:00) -> Không áp dụng surge
  const timeNoon = new Date('2026-10-23T05:00:00Z');
  const resNoon = calcFare(DEFAULT_RULES, 10, [nightSurge], timeNoon, '4seats');
  assert.equal(resNoon.multiplier, 1.0);
  assert.equal(resNoon.fare, 155000);
});

test('nhiều surge cùng lúc thì lấy hệ số LỚN NHẤT, không nhân chồng', () => {
  const multipleSurges = [
    { name: 'Giờ cao điểm chiều', multiplier: 1.2, is_active: true },
    { name: 'Thời tiết xấu', multiplier: 1.3, is_active: true },
    { name: 'Sự kiện đặc biệt', multiplier: 1.15, is_active: true },
  ];

  const result = calcFare(DEFAULT_RULES, 10, multipleSurges, new Date(), '4seats');
  // Lấy max(1.20, 1.30, 1.15) = 1.30 (không nhân chồng 1.20 * 1.30 * 1.15)
  assert.equal(result.multiplier, 1.3);
  // 154.500 * 1.30 = 200.850 -> làm tròn 201.000
  assert.equal(result.fare, 201000);
  assert.equal(result.surgeNames.length, 3);
});

test('loại xe sai bị từ chối', () => {
  assert.throws(() => calcFare(DEFAULT_RULES, 10, [], new Date(), 'invalid_car'), /Loại xe không hợp lệ/);
  assert.throws(() => calcFare(DEFAULT_RULES, 10, [], new Date(), 'bike'), /Loại xe không hợp lệ/);
  assert.throws(() => calcFare(null, 10), /Loại xe không hợp lệ/);
  assert.throws(() => calcFare(DEFAULT_RULES, -5), /Quãng đường không hợp lệ/);
});

test('thiếu biến môi trường báo lỗi', () => {
  assert.throws(() => loadConfig({}), /Thiếu biến/);
});

// ============================================================================
// TESTS CHO calcHireFare (Thuê tài xế theo giờ - tối thiểu 30 phút / 0.5 giờ)
// ============================================================================

test('calcHireFare: 0.5 giờ = 60.000 (tối thiểu 30 phút khi không surge)', () => {
  const res = calcHireFare(DEFAULT_HIRE_RULE, 0.5, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.hours, 0.5);
  assert.equal(res.baseFare, 60000);
  assert.equal(res.multiplier, 1.0);
  assert.equal(res.fare, 60000);
});

test('calcHireFare: 1 giờ = 120.000', () => {
  const res = calcHireFare(DEFAULT_HIRE_RULE, 1, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.hours, 1);
  assert.equal(res.baseFare, 120000);
  assert.equal(res.multiplier, 1.0);
  assert.equal(res.fare, 120000);
});

test('calcHireFare: 1.5 giờ = 180.000', () => {
  const res = calcHireFare(DEFAULT_HIRE_RULE, 1.5, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.hours, 1.5);
  assert.equal(res.baseFare, 180000);
  assert.equal(res.multiplier, 1.0);
  assert.equal(res.fare, 180000);
});

test('calcHireFare: 2 giờ = 240.000 khi không surge', () => {
  const res = calcHireFare(DEFAULT_HIRE_RULE, 2, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.hours, 2);
  assert.equal(res.baseFare, 240000);
  assert.equal(res.multiplier, 1.0);
  assert.equal(res.fare, 240000);
});

test('calcHireFare: 2.5 giờ = 300.000 và 3 giờ = 360.000', () => {
  const res25 = calcHireFare(DEFAULT_HIRE_RULE, 2.5, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res25.hours, 2.5);
  assert.equal(res25.baseFare, 300000);
  assert.equal(res25.fare, 300000);

  const res3 = calcHireFare(DEFAULT_HIRE_RULE, 3, [], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res3.hours, 3);
  assert.equal(res3.baseFare, 360000);
  assert.equal(res3.fare, 360000);
});

test('calcHireFare: 0.25 giờ bị từ chối (dưới mức tối thiểu 0.5h)', () => {
  assert.throws(() => calcHireFare(DEFAULT_HIRE_RULE, 0.25), /Số giờ thuê/);
});

test('calcHireFare: có phụ thu x1.2 thì 1h = 144.000', () => {
  const surge1_2 = [{ name: 'Cao điểm chiều', multiplier: 1.2, is_active: true }];
  const res = calcHireFare(DEFAULT_HIRE_RULE, 1, surge1_2, new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.hours, 1);
  assert.equal(res.baseFare, 120000);
  assert.equal(res.multiplier, 1.2);
  assert.deepEqual(res.surgeNames, ['Cao điểm chiều']);
  // 120.000 * 1.2 = 144.000
  assert.equal(res.fare, 144000);
});

test('calcHireFare: surge ban đêm', () => {
  const nightSurge = {
    name: 'Ban đêm',
    multiplier: 1.15,
    start_time: '22:00',
    end_time: '05:00',
    is_active: true,
  };

  // Lúc 23:00 giờ VN (16:00 UTC) với 1 giờ thuê
  const nightTime = new Date('2026-10-23T16:00:00Z');
  const res = calcHireFare(DEFAULT_HIRE_RULE, 1, [nightSurge], nightTime);
  assert.equal(res.hours, 1);
  assert.equal(res.multiplier, 1.15);
  assert.deepEqual(res.surgeNames, ['Ban đêm']);
  // 120.000 * 1.15 = 138.000
  assert.equal(res.fare, 138000);
});

test('calcHireFare: thời tiết xấu bật (is_manual = true, is_active = true)', () => {
  const weatherSurge = {
    name: 'Thời tiết xấu',
    multiplier: 1.1,
    start_time: null,
    end_time: null,
    is_manual: true,
    is_active: true,
  };

  const res = calcHireFare(DEFAULT_HIRE_RULE, 1, [weatherSurge], new Date('2026-10-23T05:00:00Z'));
  assert.equal(res.multiplier, 1.1);
  assert.deepEqual(res.surgeNames, ['Thời tiết xấu']);
  // 120.000 * 1.10 = 132.000
  assert.equal(res.fare, 132000);
});

test('calcHireFare: nhiều surge cùng lúc thì lấy hệ số LỚN NHẤT, không nhân chồng', () => {
  const surges = [
    { name: 'Ban đêm', multiplier: 1.15, is_active: true },
    { name: 'Thời tiết xấu', multiplier: 1.1, is_active: true },
    { name: 'Sự kiện đặc biệt', multiplier: 1.25, is_active: true },
  ];

  const res = calcHireFare(DEFAULT_HIRE_RULE, 1, surges, new Date('2026-10-23T05:00:00Z'));
  // max(1.15, 1.10, 1.25) = 1.25
  assert.equal(res.multiplier, 1.25);
  // 120.000 * 1.25 = 150.000
  assert.equal(res.fare, 150000);
  assert.equal(res.surgeNames.length, 3);
});

test('calcHireFare: hours không hợp lệ bị từ chối', () => {
  assert.throws(() => calcHireFare(DEFAULT_HIRE_RULE, 0), /Số giờ thuê không hợp lệ/);
  assert.throws(() => calcHireFare(DEFAULT_HIRE_RULE, -1), /Số giờ thuê không hợp lệ/);
  assert.throws(() => calcHireFare(DEFAULT_HIRE_RULE, NaN), /Số giờ thuê không hợp lệ/);
  assert.throws(() => calcHireFare(DEFAULT_HIRE_RULE, 'two'), /Số giờ thuê không hợp lệ/);
  assert.throws(() => calcHireFare(null, 1), /Quy tắc giá thuê tài xế không hợp lệ/);
});

// ============================================================================
// TESTS CHO stop_fee & Điểm dừng (stops)
// ============================================================================

test('calcFare: stop_fee được đọc từ rule, stop_fee = 0 thì không cộng tiền, rounding áp dụng sau khi cộng', () => {
  const customRules = {
    '4seats': {
      ...DEFAULT_RULES['4seats'],
      stop_fee: 7500, // phí điểm dừng riêng
      rounding: 1000,
    },
  };

  // 1. stop_fee được đọc từ rule và tính đúng số điểm dừng
  // 10km xe 4 chỗ: baseFare = 154.500, 1 stop = 7.500 -> tổng 162.000 -> làm tròn 162.000
  const res1 = calcFare(customRules, 10, [], new Date('2026-10-23T05:00:00Z'), '4seats', 1);
  assert.equal(res1.stopFeePerStop, 7500);
  assert.equal(res1.stopFeeTotal, 7500);
  assert.equal(res1.fare, 162000);

  // 2. stop_fee = 0 thì không cộng tiền
  const zeroStopFeeRules = {
    '4seats': {
      ...DEFAULT_RULES['4seats'],
      stop_fee: 0,
    },
  };
  const resZero = calcFare(zeroStopFeeRules, 10, [], new Date('2026-10-23T05:00:00Z'), '4seats', 2);
  assert.equal(resZero.stopFeePerStop, 0);
  assert.equal(resZero.stopFeeTotal, 0);
  // 154.500 làm tròn đến 1000 = 155.000 (giống như không có điểm dừng)
  assert.equal(resZero.fare, 155000);

  // 3. Rounding áp dụng sau khi cộng phí điểm dừng
  // Giả sử baseFare = 154.500, surge x 1.2 = 185.400.
  // 1 điểm dừng stop_fee = 5000 -> 185.400 + 5000 = 190.400.
  // rounding 1000 -> Math.round(190.400 / 1000) * 1000 = 190.000
  // (Nếu không làm tròn sau khi cộng mà làm tròn riêng: round(185.400) = 185.000 + 5000 = 190.000;
  //  nhưng với stop_fee = 300: 185.400 + 300 = 185.700 -> làm tròn sau khi cộng là 186.000, khác với 185.000 + 300)
  const roundingRules = {
    '4seats': {
      ...DEFAULT_RULES['4seats'],
      stop_fee: 300,
      rounding: 1000,
    },
  };
  const surge12 = [{ name: 'Surge', multiplier: 1.2, is_active: true }];
  const resRounding = calcFare(roundingRules, 10, surge12, new Date('2026-10-23T05:00:00Z'), '4seats', 1);
  assert.equal(resRounding.stopFeeTotal, 300);
  // 154.500 * 1.2 + 300 = 185.400 + 300 = 185.700 -> làm tròn 186.000
  assert.equal(resRounding.fare, 186000);
});

test('calcFare: hỗ trợ xe máy (motorbike) với bậc giá riêng và stop_fee', () => {
  // 10 km xe máy: 12.000 (2km đầu) + 8 * 5.000 = 52.000
  const res10 = calcFare(DEFAULT_RULES, 10, [], new Date('2026-10-23T05:00:00Z'), 'motorbike');
  assert.equal(res10.baseFare, 52000);
  assert.equal(res10.fare, 52000);

  // 1 km xe máy: giá tối thiểu 12.000
  const res1 = calcFare(DEFAULT_RULES, 1, [], new Date('2026-10-23T05:00:00Z'), 'motorbike');
  assert.equal(res1.fare, 12000);

  // 10 km xe máy + 1 điểm dừng (stop_fee = 3.000) = 55.000
  const resStop = calcFare(DEFAULT_RULES, 10, [], new Date('2026-10-23T05:00:00Z'), 'motorbike', 1);
  assert.equal(resStop.stopFeeTotal, 3000);
  assert.equal(resStop.fare, 55000);
});

test('calcHireFare: áp dụng giá sàn theo quãng đường để chuyến dài không bị rẻ bất thường', () => {
  // 1 km, 0.5h -> vẫn tối thiểu 60.000đ
  const res1km = calcHireFare(DEFAULT_HIRE_RULE, 0.5, [], new Date('2026-10-23T05:00:00Z'), 1);
  assert.equal(res1km.fare, 60000);

  // 40 km, 0.5h -> 60.000 + (40 - 2) * 12.000 = 516.000đ (tránh bị 60.000 / 40 = 1.500đ/km)
  const res40km = calcHireFare(DEFAULT_HIRE_RULE, 0.5, [], new Date('2026-10-23T05:00:00Z'), 40);
  assert.equal(res40km.distanceFloor, 516000);
  assert.equal(res40km.fare, 516000);

  // 10 km, 4h -> tiền giờ 480.000đ > sàn km 156.000đ -> giữ 480.000đ
  const res4h = calcHireFare(DEFAULT_HIRE_RULE, 4, [], new Date('2026-10-23T05:00:00Z'), 10);
  assert.equal(res4h.fare, 480000);
});

test('calcHireTripFare: gói thuê theo chuyến A->B', () => {
  assert.equal(calcHireTripFare(1.5, [], new Date('2026-10-23T05:00:00Z')).fare, 90000);
  // 10 km: 90.000 + 8 * 15.000 = 210.000
  assert.equal(calcHireTripFare(10, [], new Date('2026-10-23T05:00:00Z')).fare, 210000);
  // 20 km: 90.000 + 13 * 15.000 + 5 * 12.000 = 345.000
  assert.equal(calcHireTripFare(20, [], new Date('2026-10-23T05:00:00Z')).fare, 345000);
});
