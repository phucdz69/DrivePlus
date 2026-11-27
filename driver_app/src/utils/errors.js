// Đổi mã lỗi từ server (RPC / RLS) sang câu tiếng Việt thân thiện.
const MESSAGES = {
  OFFER_UNAVAILABLE: 'Lời mời đã hết hạn hoặc không còn hiệu lực.',
  BOOKING_TAKEN: 'Chuyến đã có tài xế khác nhận.',
  DRIVER_BUSY: 'Bạn đang có một chuyến khác chưa hoàn thành.',
  DRIVER_NOT_AVAILABLE: 'Bạn cần ở trạng thái trực tuyến và đã được duyệt để nhận chuyến.',
  STATE_CONFLICT: 'Trạng thái chuyến vừa thay đổi. Đang đồng bộ lại.',
  INVALID_TRANSITION: 'Không thể chuyển sang bước này.',
  HANDOVER_REQUIRED: 'Cần chụp đủ 4 ảnh bàn giao trước khi tiếp tục.',
  HANDOVER_PHOTOS_INVALID: 'Ảnh bàn giao chưa hợp lệ. Vui lòng chụp lại.',
  BOOKING_NOT_ASSIGNED: 'Chuyến này không thuộc về bạn.',
  CUSTOMER_CANCELLED: 'Khách đã hủy chuyến.',
  MAINTENANCE_TAKEN: 'Đơn đã có tài xế khác nhận.',
  MAINTENANCE_CANCELLED: 'Khách đã hủy đơn này.',
  CUSTOMER_APPROVAL_REQUIRED: 'Khách hàng chưa xác nhận báo giá. Vui lòng chờ khách đồng ý trên ứng dụng trước khi trả xe.',
  SERVICE_NOT_ENABLED: 'Bạn chưa bật dịch vụ này ở trang Điều phối.',
  NOT_AUTHENTICATED: 'Bạn cần đăng nhập để thực hiện thao tác này.',
  INVALID_VEHICLE_TYPE: 'Loại phương tiện không hợp lệ.',
  INVALID_NATIONAL_ID: 'Số CCCD phải gồm 9 hoặc 12 chữ số.',
  NATIONAL_ID_TAKEN: 'Số CCCD này đã được đăng ký cho một tài xế khác.',
  'Invalid login credentials': 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.',
  'Email not confirmed': 'Tài khoản chưa được kích hoạt qua email. Vui lòng kiểm tra hộp thư.',
  '42501': 'Bạn không có quyền thực hiện thao tác này.',
  '23505': 'Thao tác này đã được thực hiện trước đó.',
};

// Trả về mã lỗi nghiệp vụ nếu thông điệp của server chứa một trong các mã đã biết.
export function getErrorCode(error) {
  if (!error) return null;
  if (typeof error === 'string') return MESSAGES[error] ? error : null;
  if (error.code && MESSAGES[error.code]) return error.code;
  const text = String(error.message ?? '');
  return Object.keys(MESSAGES).find((code) => text.includes(code)) ?? null;
}

export function getErrorMessage(error, fallback = 'Đã có lỗi xảy ra. Vui lòng thử lại.') {
  const code = getErrorCode(error);
  return code ? MESSAGES[code] : fallback;
}
