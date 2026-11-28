import { colors } from '../theme';

// Hợp đồng trạng thái chuyến đi dùng chung với user_app (viết thường).
export const BOOKING_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  ARRIVED: 'arrived',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

// Thứ tự để chặn trạng thái bị "lùi" khi nhận sự kiện realtime trễ.
export const STATUS_ORDER = {
  pending: 0,
  accepted: 1,
  arrived: 2,
  in_progress: 3,
  completed: 4,
};

export const ACTIVE_STATUSES = ['accepted', 'arrived', 'in_progress'];

// Nhãn hiển thị phía tài xế.
export const STATUS_UI = {
  pending: { label: 'Chờ nhận', color: colors.warning, bg: colors.warningBg },
  accepted: { label: 'Đang đến điểm đón', color: colors.blue600, bg: colors.blue100 },
  arrived: { label: 'Đã đến điểm đón', color: colors.blue600, bg: colors.blue100 },
  in_progress: { label: 'Đang thực hiện', color: colors.violet, bg: colors.violetBg },
  completed: { label: 'Hoàn thành', color: colors.success, bg: colors.successBg },
  cancelled: { label: 'Đã hủy', color: colors.danger, bg: colors.dangerBg },
};

export { SERVICE_LABEL } from './serviceLabels';

export const SERVICE_ICON = {
  car: 'car',
  hire_driver: 'person',
  airport: 'airplane',
  maintenance: 'construct',
  inspection: 'document-text',
};
