import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFare, formatPrice } from '../pricing.js';

test('calculateFare áp dụng giá mở cửa cho 2 km đầu tiên', () => {
  assert.equal(calculateFare(1, '4seats'), 31000);
  assert.equal(calculateFare(2, '4seats'), 31000);
});

test('calculateFare tính đúng bậc lũy tiến qua mốc 12 km và 25 km', () => {
  // 2 km đầu: 30.500 + 8 km * 15.200 = 152.100 -> làm tròn 152.000
  assert.equal(calculateFare(10, '4seats'), 152000);
  // 2 km đầu (30.500) + 10 km (152.000) + 13 km (191.100) + 5 km (66.500) = 440.100 -> 440.000
  assert.equal(calculateFare(30, '4seats'), 440000);
});

test('calculateFare nhân hệ số dòng xe 7 chỗ, cao cấp và 16 chỗ rồi làm tròn nghìn đồng', () => {
  const base10 = 152100;
  assert.equal(calculateFare(10, '7seats'), Math.round((base10 * 1.2) / 1000) * 1000);
  assert.equal(calculateFare(10, 'luxury'), Math.round((base10 * 1.6) / 1000) * 1000);
  assert.equal(calculateFare(10, '16seats'), Math.round((base10 * 1.8) / 1000) * 1000);
});

test('calculateFare quay về hệ số mặc định 1 khi gặp loại xe lạ', () => {
  assert.equal(calculateFare(10, 'unknown_class'), calculateFare(10, '4seats'));
});

test('formatPrice xử lý null/undefined và thêm hậu tố đồng Việt Nam', () => {
  assert.equal(formatPrice(null), '');
  assert.equal(formatPrice(undefined), '');
  assert.ok(formatPrice(250000).endsWith('đ'));
  assert.ok(formatPrice(250000).includes('250'));
});
