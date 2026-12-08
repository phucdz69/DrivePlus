import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateMinutes, pricePerKm, formatCountdown, CAR_TYPE_LABEL } from '../offerMetrics.js';

test('estimateMinutes tính thời gian tới điểm đón theo vận tốc 25 km/h và giữ tối thiểu 1 phút', () => {
  assert.equal(estimateMinutes(5), 12);
  assert.equal(estimateMinutes(0.1), 1);
  assert.equal(estimateMinutes(0), 1);
});

test('estimateMinutes trả về null khi dữ liệu quãng đường rỗng hoặc không hợp lệ', () => {
  assert.equal(estimateMinutes(null), null);
  assert.equal(estimateMinutes(undefined), null);
  assert.equal(estimateMinutes(Number.NaN), null);
});

test('pricePerKm tính thu nhập bình quân mỗi km và chặn dữ liệu <= 0', () => {
  assert.equal(pricePerKm(150000, 10), 15000);
  assert.equal(pricePerKm('245000', '12.5'), 19600);
  assert.equal(pricePerKm(150000, 0), null);
  assert.equal(pricePerKm(-50000, 5), null);
  assert.equal(pricePerKm(null, 5), null);
});

test('formatCountdown định dạng giây dưới 1 phút và phút:giây từ 60s trở lên', () => {
  assert.equal(formatCountdown(-5), '0s');
  assert.equal(formatCountdown(45.9), '45s');
  assert.equal(formatCountdown(60), '1:00');
  assert.equal(formatCountdown(125), '2:05');
});

test('CAR_TYPE_LABEL đầy đủ 5 phân loại xe dùng chung với màn hình nhận đơn', () => {
  for (const key of ['motorbike', '4seats', '7seats', '16seats', 'luxury']) {
    assert.ok(typeof CAR_TYPE_LABEL[key] === 'string' && CAR_TYPE_LABEL[key].length > 0);
  }
});
