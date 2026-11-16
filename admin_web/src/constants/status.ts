export interface StatusConfig {
  label: string
  color: string
  bg: string
  border?: string
}

export const BOOKING_STATUS: Record<string, StatusConfig> = {
  pending: { label: 'Chờ xác nhận', color: '#D97706', bg: '#FEF3C7' },
  accepted: { label: 'Đã nhận', color: '#2563EB', bg: '#DBEAFE' },
  arrived: { label: 'Tài xế đã đến', color: '#C2410C', bg: '#FFEDD5' },
  in_progress: { label: 'Đang thực hiện', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { label: 'Hoàn thành', color: '#16A34A', bg: '#DCFCE7' },
  cancelled: { label: 'Đã hủy', color: '#DC2626', bg: '#FEE2E2' },
}

export const DRIVER_STATUS: Record<string, StatusConfig> = {
  pending: { label: 'Chờ duyệt', color: '#D97706', bg: '#FEF3C7' },
  approved: { label: 'Đang hoạt động', color: '#16A34A', bg: '#DCFCE7' },
  suspended: { label: 'Đã khóa', color: '#DC2626', bg: '#FEE2E2' },
}

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: 'Tiền mặt',
  wallet: 'Ví DrivePlus',
}
