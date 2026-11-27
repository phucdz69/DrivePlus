import test from 'node:test';
import assert from 'node:assert/strict';
import { rideReducer, initialState, PHASE, deriveNextAction } from '../rideMachine.js';

const run = (actions, start = initialState) => actions.reduce(rideReducer, start);
const offer = { id: 'o1', booking_id: 'b1' };
const booking = (status, extra = {}) => ({ id: 'b1', status, service_type: 'car', ...extra });
const idle = () => run([{ type: 'GO_ONLINE' }, { type: 'ONLINE_OK' }]);
const onTrip = (status) =>
  run(
    [{ type: 'OFFER_IN', offer }, { type: 'ACCEPT' }, { type: 'ACCEPT_OK', booking: booking(status) }],
    idle(),
  );

test('online flow và rollback', () => {
  assert.equal(idle().phase, PHASE.IDLE);
  const failed = run([{ type: 'GO_ONLINE' }, { type: 'ONLINE_FAIL', error: 'x' }]);
  assert.equal(failed.phase, PHASE.OFFLINE);
  assert.equal(rideReducer(idle(), { type: 'GO_OFFLINE' }).phase, PHASE.OFFLINE);
});

test('nhận cuốc thành công', () => {
  const s = onTrip('accepted');
  assert.equal(s.phase, PHASE.ON_TRIP);
  assert.equal(s.offer, null);
});

test('bỏ qua OFFER_IN khi đang ON_TRIP hoặc ACCEPTING', () => {
  const accepting = run([{ type: 'OFFER_IN', offer }, { type: 'ACCEPT' }], idle());
  assert.equal(rideReducer(accepting, { type: 'OFFER_IN', offer: { id: 'o2' } }), accepting);
  const trip = onTrip('accepted');
  assert.equal(rideReducer(trip, { type: 'OFFER_IN', offer: { id: 'o2' } }), trip);
});

test('ACCEPT hai lần không đổi state lần hai', () => {
  const s = run([{ type: 'OFFER_IN', offer }, { type: 'ACCEPT' }], idle());
  assert.equal(rideReducer(s, { type: 'ACCEPT' }), s);
});

test('ACCEPT_FAIL về IDLE kèm lỗi', () => {
  const s = run(
    [{ type: 'OFFER_IN', offer }, { type: 'ACCEPT' }, { type: 'ACCEPT_FAIL', error: 'BOOKING_TAKEN' }],
    idle(),
  );
  assert.equal(s.phase, PHASE.IDLE);
  assert.equal(s.error, 'BOOKING_TAKEN');
});

test('OFFER_GONE chỉ đóng đúng offer; đang ACCEPTING thì giữ nguyên', () => {
  const offered = run([{ type: 'OFFER_IN', offer }], idle());
  assert.equal(rideReducer(offered, { type: 'OFFER_GONE', offerId: 'other' }), offered);
  assert.equal(rideReducer(offered, { type: 'OFFER_GONE', offerId: 'o1' }).phase, PHASE.IDLE);
  const accepting = rideReducer(offered, { type: 'ACCEPT' });
  assert.equal(rideReducer(accepting, { type: 'OFFER_GONE', offerId: 'o1' }), accepting);
});

test('BOOKING_UPDATE không làm lùi trạng thái', () => {
  const trip = onTrip('arrived');
  assert.equal(rideReducer(trip, { type: 'BOOKING_UPDATE', booking: booking('accepted') }), trip);
  assert.equal(
    rideReducer(trip, { type: 'BOOKING_UPDATE', booking: booking('in_progress') }).booking.status,
    'in_progress',
  );
});

test('BOOKING_UPDATE bỏ qua booking khác; cancelled/pending kết thúc chuyến', () => {
  const trip = onTrip('accepted');
  assert.equal(rideReducer(trip, { type: 'BOOKING_UPDATE', booking: { id: 'zzz', status: 'cancelled' } }), trip);
  const cancelled = rideReducer(trip, { type: 'BOOKING_UPDATE', booking: booking('cancelled') });
  assert.equal(cancelled.phase, PHASE.IDLE);
  assert.equal(cancelled.error, 'CUSTOMER_CANCELLED');
  assert.equal(rideReducer(trip, { type: 'BOOKING_UPDATE', booking: booking('pending') }).phase, PHASE.IDLE);
});

test('ADVANCE, CONFLICT rồi SYNC_OK theo DB', () => {
  let s = run([{ type: 'ADVANCE' }, { type: 'CONFLICT' }], onTrip('accepted'));
  assert.equal(s.phase, PHASE.SYNCING);
  assert.equal(rideReducer(s, { type: 'ADVANCE' }), s);
  s = rideReducer(s, { type: 'SYNC_OK', booking: booking('arrived') });
  assert.equal(s.phase, PHASE.ON_TRIP);
  assert.equal(s.booking.status, 'arrived');
  assert.equal(rideReducer(s, { type: 'SYNC_OK', booking: null }).phase, PHASE.IDLE);
});

test('hoàn thành rồi DISMISS_SUMMARY về IDLE', () => {
  const s = run([{ type: 'ADVANCE' }, { type: 'ADVANCE_OK', booking: booking('completed') }], onTrip('in_progress'));
  assert.equal(rideReducer(s, { type: 'DISMISS_SUMMARY' }).phase, PHASE.IDLE);
});

test('deriveNextAction theo service_type', () => {
  assert.equal(deriveNextAction(booking('accepted')).nextStatus, 'arrived');
  assert.equal(deriveNextAction(booking('arrived')).requiresHandover, null);
  assert.equal(deriveNextAction(booking('arrived', { service_type: 'hire_driver' })).requiresHandover, null);
  assert.equal(deriveNextAction(booking('arrived', { service_type: 'hire_driver' })).nextStatus, 'in_progress');
  assert.equal(deriveNextAction(booking('in_progress', { service_type: 'hire_driver' })).requiresHandover, null);
  assert.equal(deriveNextAction(booking('in_progress', { service_type: 'hire_driver' })).nextStatus, 'completed');
  assert.equal(deriveNextAction(booking('completed')), null);
});
