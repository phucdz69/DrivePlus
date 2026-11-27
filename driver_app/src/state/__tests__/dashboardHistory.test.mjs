import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptanceRate, buildInsights, lastSevenDays, summarizeToday } from '../dashboardStats.js';
import { filterHistory, groupByDay, mergeHistory, summarizeHistory } from '../historyStats.js';
import { CAR_TYPE_LABEL, estimateMinutes, pricePerKm } from '../../utils/offerMetrics.js';

const NOW = new Date(2026, 9, 28, 15, 0, 0);
const at = (daysAgo, hour = 10) => new Date(2026, 9, 28 - daysAgo, hour, 0, 0).toISOString();
const trip = (id, daysAgo, price, status = 'completed') => ({
  id,
  service_type: 'car',
  status,
  estimated_price: price,
  completed_at: at(daysAgo),
  pickup_address: 'A',
  dropoff_address: 'B',
});

test('thu nhập và số chuyến hôm nay', () => {
  const today = summarizeToday([trip('1', 0, 50000), trip('2', 0, 70000), trip('3', 1, 99999)], NOW);
  assert.deepEqual(today, { trips: 2, income: 120000 });
  assert.deepEqual(summarizeToday([], NOW), { trips: 0, income: 0 });
});

test('7 ngày gần nhất: đủ 7 phần tử, hôm nay ở cuối', () => {
  const days = lastSevenDays([trip('1', 0, 50000), trip('2', 3, 30000), trip('3', 10, 99999)], NOW);
  assert.equal(days.length, 7);
  assert.equal(days[6].isToday, true);
  assert.equal(days[6].amount, 50000);
  assert.equal(days[3].amount, 30000);
  assert.equal(days.reduce((sum, d) => sum + d.amount, 0), 80000);
});

test('tỷ lệ nhận cuốc bỏ qua lời mời đang chờ và bị khách hủy', () => {
  const offers = [
    { status: 'accepted' },
    { status: 'declined' },
    { status: 'expired' },
    { status: 'accepted' },
    { status: 'pending' },
    { status: 'cancelled' },
  ];
  const result = acceptanceRate(offers);
  assert.equal(result.total, 4);
  assert.equal(result.accepted, 2);
  assert.equal(result.rate, 0.5);
  assert.equal(acceptanceRate([]).rate, null);
});

test('gợi ý thông minh theo tình trạng tài xế', () => {
  const none = buildInsights({ services: [], isOnline: true, hasLocation: false });
  assert.deepEqual(none.map((i) => i.id), ['no-services', 'no-location']);

  const bike = buildInsights({ services: ['hire_driver'], vehicleType: 'motorbike' });
  assert.deepEqual(bike.map((i) => i.id), ['motorbike']);

  const jobs = buildInsights({ services: ['maintenance'], openMaintenance: 3 });
  assert.equal(jobs[0].id, 'open-maintenance');
  assert.ok(jobs[0].text.includes('3'));
  assert.equal(buildInsights({ services: ['car'], openMaintenance: 3 }).length, 0);

  const low = buildInsights({ services: ['car'], acceptance: { total: 10, accepted: 2, rate: 0.2 } });
  assert.equal(low[0].id, 'low-acceptance');
  assert.equal(buildInsights({ services: ['car'], acceptance: { total: 2, accepted: 0, rate: 0 } }).length, 0);
});

test('gộp, lọc và nhóm lịch sử theo ngày', () => {
  const jobs = [
    { id: 'm1', service_type: 'periodic', status: 'completed', driver_stage: 'delivered', updated_at: at(1, 9), transport_fee: 40000, pickup_address: 'C', center_name: 'Center' },
    { id: 'm2', service_type: 'inspection', status: 'cancelled', driver_stage: null, updated_at: at(0, 8), pickup_address: 'D', center_name: 'Center' },
    { id: 'm3', service_type: 'inspection', status: 'quoted', driver_stage: 'delivered', updated_at: at(0, 9), transport_fee: 150000, repair_quote: 300000, pickup_address: 'E', center_name: 'Center' },
  ];
  const items = mergeHistory([trip('1', 0, 50000), trip('2', 2, 60000, 'cancelled')], jobs);
  assert.equal(items.length, 5);
  assert.ok(items[0].time >= items[1].time);

  assert.equal(filterHistory(items, 'completed').length, 2);
  assert.equal(filterHistory(items, 'cancelled').length, 2);
  assert.equal(filterHistory(items, 'all').length, 5);

  const summary = summarizeHistory(items);
  assert.deepEqual(summary, { total: 5, completed: 2, cancelled: 3, income: 90000 });

  const groups = groupByDay(items, NOW);
  assert.equal(groups[0].title, 'Hôm nay');
  assert.equal(groups[1].title, 'Hôm qua');
  assert.equal(groups[0].items.length, 3);
});

test('số liệu lời mời', () => {
  assert.equal(estimateMinutes(2.5), 6);
  assert.equal(estimateMinutes(0.1), 1);
  assert.equal(estimateMinutes(null), null);
  assert.equal(pricePerKm(60000, 3), 20000);
  assert.equal(pricePerKm(null, 3), null);
  assert.equal(pricePerKm(60000, 0), null);
  assert.equal(CAR_TYPE_LABEL['7seats'], 'Xe 7 chỗ');
});

test('đồng hồ đếm ngược và gợi ý yêu cầu riêng', async () => {
  const { formatCountdown } = await import('../../utils/offerMetrics.js');
  assert.equal(formatCountdown(45), '45s');
  assert.equal(formatCountdown(60), '1:00');
  assert.equal(formatCountdown(150), '2:30');
  assert.equal(formatCountdown(-3), '0s');

  const online = buildInsights({ services: ['car'], pendingPrivate: 2, isOnline: true });
  assert.equal(online[0].id, 'private-waiting');
  assert.ok(online[0].text.includes('2 yêu cầu riêng'));
  const offline = buildInsights({ services: ['car'], pendingPrivate: 1, isOnline: false });
  assert.ok(offline[0].text.includes('Bật trực tuyến'));
  assert.equal(buildInsights({ services: ['car'], pendingPrivate: 0 }).length, 0);
});

test('hướng di chuyển: tính từ hai vị trí khi thiết bị không báo', async () => {
  const { bearingBetween, distanceMeters, resolveHeading } = await import('../../utils/geo.js');
  const origin = { latitude: 10.7769, longitude: 106.7009 };
  const north = { latitude: 10.7779, longitude: 106.7009 };
  const east = { latitude: 10.7769, longitude: 106.7019 };
  assert.ok(Math.abs(bearingBetween(origin, north) - 0) < 0.5);
  assert.ok(Math.abs(bearingBetween(origin, east) - 90) < 0.5);
  assert.ok(Math.abs(bearingBetween(north, origin) - 180) < 0.5);
  assert.ok(distanceMeters(origin, north) > 100 && distanceMeters(origin, north) < 120);

  // Thiết bị báo hướng thì dùng luôn
  assert.equal(resolveHeading(75, origin, east), 75);
  // Không báo, di chuyển rõ ràng -> suy ra
  assert.ok(Math.abs(resolveHeading(null, origin, east) - 90) < 0.5);
  // Đứng yên (dưới 4 m) -> giữ hướng cũ để mũi tên không giật
  assert.equal(resolveHeading(null, { ...origin, heading: 200 }, { latitude: 10.77691, longitude: 106.70091 }), 200);
  // Chưa có vị trí trước đó
  assert.equal(resolveHeading(null, null, origin), null);
});
