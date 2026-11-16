// Các dịch vụ tài xế có thể nhận, tương ứng với các dịch vụ trên trang chủ user_app.
// `key` trùng với drivers.active_services và bookings.service_type
// (bảo dưỡng/đăng kiểm là 'maintenance'/'inspection' của maintenance_appointments).
export const DRIVER_SERVICES = [
  {
    key: 'car',
    title: 'Đặt xe',
    icon: 'car-sport',
    color: '#2563EB',
    description: 'Chở khách theo yêu cầu đặt xe, nhận chuyến tức thì.',
  },
  {
    key: 'hire_driver',
    title: 'Thuê tài xế',
    icon: 'person',
    color: '#2563EB',
    description: 'Lái xe hộ cho khách bằng xe của khách, có chụp ảnh bàn giao.',
  },
  {
    key: 'airport',
    title: 'Xe sân bay',
    icon: 'airplane',
    color: '#2563EB',
    description: 'Đón và tiễn khách tại sân bay.',
  },
  {
    key: 'maintenance',
    title: 'Bảo dưỡng',
    icon: 'construct',
    color: '#F59E0B',
    description: 'Nhận xe của khách, đưa tới cơ sở bảo dưỡng và trả xe sau khi xong.',
  },
  {
    key: 'inspection',
    title: 'Đăng kiểm hộ',
    icon: 'document-text',
    color: '#F59E0B',
    description: 'Đưa xe của khách đi đăng kiểm và trả xe sau khi xong.',
  },
];

export const ALL_SERVICE_KEYS = DRIVER_SERVICES.map((service) => service.key);

// Đơn bảo dưỡng của khách có service_type 'periodic' hoặc 'inspection'.
export const maintenanceServiceKey = (serviceType) => (serviceType === 'inspection' ? 'inspection' : 'maintenance');
