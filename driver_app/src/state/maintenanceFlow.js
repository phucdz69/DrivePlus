// Các bước tài xế đi cùng một đơn bảo dưỡng/đăng kiểm hộ (maintenance_appointments.driver_stage).
// Hàm thuần, không import React/Supabase để dễ kiểm thử. Quy tắc chuyển bước do server (advance_maintenance) quyết định.

export const STAGES = ['accepted', 'arrived', 'picked_up', 'at_center', 'returning', 'delivered'];

export const STAGE_LABEL = {
  accepted: 'Đang đến nhận xe',
  arrived: 'Đã đến điểm nhận xe',
  picked_up: 'Đang đưa xe tới cơ sở',
  at_center: 'Xe đang ở cơ sở',
  returning: 'Đang trả xe cho khách',
  delivered: 'Đã trả xe',
};

// Đơn còn đang làm: đã nhận, chưa trả xe, chưa bị khách hủy.
export function isJobActive(job) {
  return Boolean(job && job.driver_stage && job.driver_stage !== 'delivered' && job.status !== 'cancelled');
}

// Việc cần làm ở bước hiện tại. `requiresHandover` là loại ảnh phải nộp trước khi sang bước kế.
export function deriveMaintenanceAction(job) {
  switch (job?.driver_stage) {
    case 'accepted':
      return { nextStage: 'arrived', label: 'Đã đến điểm nhận xe', requiresHandover: null };
    case 'arrived':
      return { nextStage: 'picked_up', label: 'Chụp ảnh nhận xe', requiresHandover: 'pickup' };
    case 'picked_up':
      return { nextStage: 'at_center', label: 'Đã giao xe tại cơ sở', requiresHandover: null };
    case 'at_center':
      return { nextStage: 'returning', label: 'Đã lấy xe từ cơ sở', requiresHandover: null };
    case 'returning':
      return { nextStage: 'delivered', label: 'Chụp ảnh trả xe', requiresHandover: 'return' };
    default:
      return null;
  }
}

// Điểm đến của bước hiện tại: nhà khách (nhận xe / trả xe) hoặc cơ sở bảo dưỡng.
export function getStageTarget(job) {
  if (!job) return null;
  if (job.driver_stage === 'picked_up' || job.driver_stage === 'at_center') {
    return {
      kind: 'center',
      title: 'CƠ SỞ BẢO DƯỠNG',
      name: job.center_name ?? null,
      address: job.center_address ?? null,
      lat: job.center_lat ?? null,
      lng: job.center_lng ?? null,
    };
  }
  return {
    kind: 'customer',
    title: job.driver_stage === 'returning' ? 'ĐỊA CHỈ TRẢ XE' : 'ĐỊA CHỈ NHẬN XE',
    name: job.customer_name ?? null,
    address: job.pickup_address ?? null,
    lat: job.pickup_latitude != null ? Number(job.pickup_latitude) : null,
    lng: job.pickup_longitude != null ? Number(job.pickup_longitude) : null,
  };
}

// Tài xế chỉ bỏ đơn được trước khi nhận xe.
export function canDriverCancel(job) {
  return Boolean(job && job.status !== 'cancelled' && ['accepted', 'arrived'].includes(job.driver_stage));
}

// Nhóm bước dùng để quyết định khi nào tính lại đường đi (tiết kiệm hạn mức Goong).
export function getRouteLeg(job) {
  if (!job) return null;
  return job.driver_stage === 'picked_up' ? 'to_center' : job.driver_stage === 'returning' ? 'to_customer_back' : 'to_customer';
}
