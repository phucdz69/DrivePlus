export interface ServiceConfig {
  label: string
  color: string
}

export const SERVICES: Record<string, ServiceConfig> = {
  car: { label: 'Đặt xe', color: '#2563EB' },
  hire_driver: { label: 'Thuê tài xế', color: '#2563EB' },
  airport: { label: 'Xe sân bay', color: '#2563EB' },
  periodic: { label: 'Bảo dưỡng', color: '#F59E0B' },
  inspection: { label: 'Đăng kiểm hộ', color: '#F59E0B' },
}

export const CAR_TYPE_LABEL: Record<string, string> = {
  '4seats': 'Xe 4 chỗ',
  '7seats': 'Xe 7 chỗ',
}
