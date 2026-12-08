import test from 'node:test'
import assert from 'node:assert/strict'
import { isForbiddenError, friendlyError } from '../errors.ts'
import { formatPrice, formatDateTime, formatDistance } from '../format.ts'
import { SERVICES, CAR_TYPE_LABEL } from '../../constants/services.ts'
import { BOOKING_STATUS, DRIVER_STATUS, PAYMENT_METHOD_LABEL } from '../../constants/status.ts'

test('isForbiddenError nhận diện mã Postgres 42501', () => {
  assert.equal(isForbiddenError({ code: '42501', message: 'permission denied' }), true)
})

test('isForbiddenError nhận diện thông báo lỗi NOT_ADMIN từ RPC', () => {
  assert.equal(isForbiddenError({ message: 'RPC failed: NOT_ADMIN' }), true)
})

test('isForbiddenError trả về false cho lỗi nghiệp vụ thông thường hoặc null', () => {
  assert.equal(isForbiddenError({ message: 'BOOKING_TAKEN' }), false)
  assert.equal(isForbiddenError(null), false)
})

test('friendlyError dịch 42501 và NOT_ADMIN sang thông báo không lộ cấu trúc DB', () => {
  assert.equal(friendlyError({ code: '42501' }), 'Phiên quản trị không hợp lệ.')
  assert.equal(friendlyError({ message: 'NOT_ADMIN' }), 'Phiên quản trị không hợp lệ.')
})

test('friendlyError xử lý sai thông tin đăng nhập không phân biệt hoa thường', () => {
  assert.equal(friendlyError({ message: 'Invalid login credentials' }), 'Email hoặc mật khẩu không đúng.')
  assert.equal(friendlyError({ message: 'INVALID LOGIN CREDENTIALS' }), 'Email hoặc mật khẩu không đúng.')
})

test('friendlyError trả chuỗi rỗng khi không có lỗi và fallback cho lỗi hệ thống lạ', () => {
  assert.equal(friendlyError(null), '')
  assert.equal(friendlyError({ message: 'internal stack trace pg_catalog' }), 'Có lỗi xảy ra, vui lòng thử lại.')
})

test('formatPrice xử lý null/undefined và thêm hậu tố đồng Việt Nam', () => {
  assert.equal(formatPrice(null), '')
  assert.equal(formatPrice(undefined), '')
  assert.ok(formatPrice(350000).endsWith('đ'))
})

test('formatDistance làm tròn 1 chữ số thập phân kèm đơn vị km', () => {
  assert.equal(formatDistance(null), '')
  assert.equal(formatDistance(12), '12.0 km')
  assert.equal(formatDistance('4.56'), '4.6 km')
})

test('formatDateTime xử lý chuỗi thời gian ISO và giá trị rỗng', () => {
  assert.equal(formatDateTime(null), '')
  assert.equal(formatDateTime(undefined), '')
  const formatted = formatDateTime('2026-11-29T08:30:00Z')
  assert.ok(formatted.includes(':'))
})

test('Từ điển dịch vụ SERVICES đầy đủ 5 dịch vụ khớp CSDL (gồm periodic và inspection)', () => {
  for (const key of ['car', 'hire_driver', 'airport', 'periodic', 'inspection']) {
    assert.ok(SERVICES[key]?.label && SERVICES[key]?.color)
  }
})

test('Từ điển trạng thái BOOKING_STATUS và DRIVER_STATUS khớp ràng buộc PostgreSQL', () => {
  for (const st of ['pending', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled']) {
    assert.ok(BOOKING_STATUS[st]?.label && BOOKING_STATUS[st]?.bg)
  }
  for (const dst of ['pending', 'approved', 'suspended']) {
    assert.ok(DRIVER_STATUS[dst]?.label && DRIVER_STATUS[dst]?.color)
  }
})

test('Từ điển loại xe CAR_TYPE_LABEL và phương thức thanh toán PAYMENT_METHOD_LABEL đầy đủ', () => {
  assert.equal(CAR_TYPE_LABEL['4seats'], 'Xe 4 chỗ')
  assert.equal(CAR_TYPE_LABEL['7seats'], 'Xe 7 chỗ')
  assert.equal(PAYMENT_METHOD_LABEL.cash, 'Tiền mặt')
  assert.equal(PAYMENT_METHOD_LABEL.wallet, 'Ví DrivePlus')
})
