import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceMeters, bearingBetween, resolveHeading } from '../geo.js';

const D1 = { latitude: 10.7769, longitude: 106.7009 }; // Ho Chi Minh City Center
const NORTH_1KM = { latitude: 10.7859, longitude: 106.7009 }; // ~1.00 km North
const EAST = { latitude: 10.7769, longitude: 106.7109 }; // ~1.09 km East

test('distanceMeters trả về 0 khi hai điểm trùng nhau', () => {
  assert.equal(distanceMeters(D1, D1), 0);
});

test('distanceMeters tính chính xác khoảng cách Haversine ~1 km', () => {
  const meters = distanceMeters(D1, NORTH_1KM);
  assert.ok(meters > 990 && meters < 1015, `Unexpected distance: ${meters}`);
});

test('bearingBetween trả đúng hướng chính Bắc (~0°) và chính Đông (~90°)', () => {
  const north = bearingBetween(D1, NORTH_1KM);
  const east = bearingBetween(D1, EAST);
  assert.ok(north < 1 || north > 359, `Expected ~0 deg, got ${north}`);
  assert.ok(Math.abs(east - 90) < 1, `Expected ~90 deg, got ${east}`);
});

test('resolveHeading ưu tiên góc hướng hợp lệ do thiết bị báo', () => {
  assert.equal(resolveHeading(142.5, { ...D1, heading: 10 }, NORTH_1KM), 142.5);
});

test('resolveHeading giữ nguyên hướng cũ khi xe nhích dưới 4 mét (chống rung GPS)', () => {
  const jitter = { latitude: D1.latitude + 0.00001, longitude: D1.longitude }; // ~1.1m
  assert.equal(resolveHeading(null, { ...D1, heading: 75 }, jitter), 75);
});

test('resolveHeading tự tính hướng mới khi di chuyển >= 4 mét và trả null nếu chưa có lịch sử', () => {
  const heading = resolveHeading(undefined, { ...D1, heading: 180 }, EAST);
  assert.ok(Math.abs(heading - 90) < 1);
  assert.equal(resolveHeading(null, null, EAST), null);
});
