import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGES,
  canDriverCancel,
  deriveMaintenanceAction,
  getRouteLeg,
  getStageTarget,
  isJobActive,
} from '../maintenanceFlow.js';

const job = (driver_stage, extra = {}) => ({
  id: 'm1',
  status: 'pending',
  driver_stage,
  pickup_address: 'Nguyễn Huệ',
  pickup_latitude: '10.7741000',
  pickup_longitude: '106.7030000',
  center_name: 'Auto Care Q7',
  center_address: 'Q7',
  center_lat: 10.7298,
  center_lng: 106.718,
  customer_name: 'Khách',
  ...extra,
});

test('chuỗi bước đi tuần tự tới delivered', () => {
  let stage = 'accepted';
  const seen = [stage];
  for (let i = 0; i < 10; i++) {
    const action = deriveMaintenanceAction(job(stage));
    if (!action) break;
    stage = action.nextStage;
    seen.push(stage);
  }
  assert.deepEqual(seen, STAGES);
  assert.equal(deriveMaintenanceAction(job('delivered')), null);
  assert.equal(deriveMaintenanceAction(null), null);
});

test('chỉ nhận xe và trả xe cần ảnh bàn giao', () => {
  assert.equal(deriveMaintenanceAction(job('accepted')).requiresHandover, null);
  assert.equal(deriveMaintenanceAction(job('arrived')).requiresHandover, 'pickup');
  assert.equal(deriveMaintenanceAction(job('picked_up')).requiresHandover, null);
  assert.equal(deriveMaintenanceAction(job('at_center')).requiresHandover, null);
  assert.equal(deriveMaintenanceAction(job('returning')).requiresHandover, 'return');
});

test('điểm đến đổi theo bước: khách rồi cơ sở rồi lại khách', () => {
  assert.equal(getStageTarget(job('accepted')).kind, 'customer');
  assert.equal(getStageTarget(job('arrived')).kind, 'customer');
  const toCenter = getStageTarget(job('picked_up'));
  assert.equal(toCenter.kind, 'center');
  assert.equal(toCenter.lat, 10.7298);
  assert.equal(getStageTarget(job('at_center')).kind, 'center');
  const back = getStageTarget(job('returning'));
  assert.equal(back.kind, 'customer');
  assert.equal(back.title, 'ĐỊA CHỈ TRẢ XE');
  assert.equal(back.lat, 10.7741);
});

test('đơn còn hoạt động và quyền bỏ đơn', () => {
  assert.equal(isJobActive(job('accepted')), true);
  assert.equal(isJobActive(job('delivered')), false);
  assert.equal(isJobActive(job('accepted', { status: 'cancelled' })), false);
  assert.equal(isJobActive(job(null)), false);
  assert.equal(canDriverCancel(job('accepted')), true);
  assert.equal(canDriverCancel(job('arrived')), true);
  assert.equal(canDriverCancel(job('picked_up')), false);
  assert.equal(canDriverCancel(job('accepted', { status: 'cancelled' })), false);
});

test('nhóm chặng đường chỉ đổi khi đổi điểm đến', () => {
  assert.equal(getRouteLeg(job('accepted')), getRouteLeg(job('arrived')));
  assert.notEqual(getRouteLeg(job('arrived')), getRouteLeg(job('picked_up')));
  assert.equal(getRouteLeg(job('picked_up')), 'to_center');
  assert.equal(getRouteLeg(job('returning')), 'to_customer_back');
});
