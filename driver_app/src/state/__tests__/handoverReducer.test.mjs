import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANGLES,
  canSubmitHandover,
  getHandoverPaths,
  handoverReducer,
  initialHandoverState,
} from '../handoverReducer.js';

const run = (actions, start = initialHandoverState) => actions.reduce(handoverReducer, start);

test('chỉ bật xác nhận khi đủ 4 ảnh đã upload', () => {
  let s = initialHandoverState;
  ANGLES.slice(0, 3).forEach((angle, i) => {
    s = run([{ type: 'CAPTURED', angle, uri: `u${i}`, attemptId: 1 }, { type: 'UPLOAD_OK', angle, attemptId: 1, path: `p${i}` }], s);
  });
  assert.equal(canSubmitHandover(s), false);
  s = run([{ type: 'CAPTURED', angle: 'right', uri: 'u3', attemptId: 1 }, { type: 'UPLOAD_OK', angle: 'right', attemptId: 1, path: 'p3' }], s);
  assert.equal(canSubmitHandover(s), true);
  assert.deepEqual(getHandoverPaths(s), ['p0', 'p1', 'p2', 'p3']);
});

test('kết quả upload cũ bị bỏ khi đã chụp lại', () => {
  const s = run([
    { type: 'CAPTURED', angle: 'front', uri: 'old', attemptId: 1 },
    { type: 'CAPTURED', angle: 'front', uri: 'new', attemptId: 2 },
    { type: 'UPLOAD_OK', angle: 'front', attemptId: 1, path: 'old-path' },
  ]);
  assert.equal(s.photos.front.status, 'uploading');
  assert.equal(s.photos.front.uri, 'new');
  const done = handoverReducer(s, { type: 'UPLOAD_OK', angle: 'front', attemptId: 2, path: 'new-path' });
  assert.equal(done.photos.front.path, 'new-path');
});

test('ảnh lỗi thử lại được và không ảnh hưởng ảnh khác', () => {
  let s = run([
    { type: 'CAPTURED', angle: 'front', uri: 'a', attemptId: 1 },
    { type: 'UPLOAD_OK', angle: 'front', attemptId: 1, path: 'pa' },
    { type: 'CAPTURED', angle: 'rear', uri: 'b', attemptId: 1 },
    { type: 'UPLOAD_FAIL', angle: 'rear', attemptId: 1, error: 'net' },
  ]);
  assert.equal(s.photos.rear.status, 'failed');
  assert.equal(s.photos.front.status, 'uploaded');
  s = handoverReducer(s, { type: 'RETRY', angle: 'rear', attemptId: 2 });
  assert.equal(s.photos.rear.status, 'uploading');
  // RETRY trên ảnh không lỗi thì bỏ qua
  assert.equal(handoverReducer(s, { type: 'RETRY', angle: 'front', attemptId: 9 }), s);
});

test('checklist và reset', () => {
  const s = handoverReducer(initialHandoverState, { type: 'SET_CHECKLIST', patch: { paint_scratch: true } });
  assert.equal(s.checklist.paint_scratch, true);
  assert.equal(s.checklist.fuel_level_percent, 50);
  assert.equal(handoverReducer(s, { type: 'RESET' }), initialHandoverState);
});
