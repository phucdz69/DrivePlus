import test from 'node:test';
import assert from 'node:assert/strict';
import { getErrorCode, getErrorMessage } from '../errors.js';
import { validateIdentifier } from '../helpers.js';
import { DRIVER_SERVICES, ALL_SERVICE_KEYS, maintenanceServiceKey } from '../../constants/driverServices.js';
import { SERVICE_LABEL } from '../../constants/serviceLabels.js';

test('getErrorCode trích xuất đúng mã từ chuỗi, Postgres SQLSTATE và thông báo RPC', () => {
  assert.equal(getErrorCode('OFFER_UNAVAILABLE'), 'OFFER_UNAVAILABLE');
  assert.equal(getErrorCode({ code: '42501', message: 'permission denied' }), '42501');
  assert.equal(getErrorCode({ code: '23505', message: 'duplicate key value' }), '23505');
  assert.equal(
    getErrorCode({ message: 'CUSTOMER_APPROVAL_REQUIRED: Khách hàng chưa xác nhận báo giá' }),
    'CUSTOMER_APPROVAL_REQUIRED',
  );
  assert.equal(getErrorCode(null), null);
});

test('getErrorMessage dịch mã lỗi sang tiếng Việt thân thiện và dùng fallback khi lỗi lạ', () => {
  assert.ok(getErrorMessage({ code: '42501' }).includes('không có quyền'));
  assert.ok(getErrorMessage({ message: 'HANDOVER_REQUIRED' }).includes('4 ảnh'));
  assert.ok(getErrorMessage('MAINTENANCE_CANCELLED').includes('Khách đã hủy'));
  assert.equal(getErrorMessage({ message: 'SOMETHING_NEW' }, 'Thử lại sau'), 'Thử lại sau');
});

test('validateIdentifier kiểm tra email và số điện thoại Việt Nam hợp lệ', () => {
  assert.equal(validateIdentifier('driver@driveplus.vn'), true);
  assert.equal(validateIdentifier('0901234567'), true);
  assert.equal(validateIdentifier('0387654321'), true);
  assert.equal(validateIdentifier(''), false);
  assert.equal(validateIdentifier('not-an-email'), false);
  assert.equal(validateIdentifier('012345'), false);
});

test('driverServices và serviceLabels đồng bộ đầy đủ 5 dịch vụ của tài xế', () => {
  assert.deepEqual(ALL_SERVICE_KEYS, ['car', 'hire_driver', 'airport', 'maintenance', 'inspection']);
  for (const key of ALL_SERVICE_KEYS) {
    assert.ok(typeof SERVICE_LABEL[key] === 'string' && SERVICE_LABEL[key].length > 0);
  }
  assert.equal(DRIVER_SERVICES.length, 5);
  assert.equal(maintenanceServiceKey('inspection'), 'inspection');
  assert.equal(maintenanceServiceKey('periodic'), 'maintenance');
});
