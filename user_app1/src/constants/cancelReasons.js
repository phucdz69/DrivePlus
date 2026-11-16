export const CANCEL_REASONS = [
  { id: 'changed_mind', label: 'Tôi đổi ý' },
  { id: 'driver_too_far', label: 'Tài xế ở quá xa' },
  { id: 'wrong_address', label: 'Nhập sai địa chỉ' },
  { id: 'driver_asked_cancel', label: 'Tài xế yêu cầu hủy' },
  { id: 'booked_by_mistake', label: 'Đặt nhầm' },
  { id: 'other', label: 'Lý do khác' },
];

/**
 * Lấy danh sách lý do hủy theo trạng thái của chuyến đi:
 * - Khi chuyến pending (chưa có tài xế): chỉ hiện changed_mind, wrong_address, booked_by_mistake, other.
 * - Khi chuyến accepted hoặc arrived: hiện đủ 6 lý do.
 *
 * @param {string} [status='pending']
 * @returns {Array<{ id: string, label: string }>}
 */
export const getCancelReasonsByStatus = (status) => {
  if (status === 'accepted' || status === 'arrived') {
    return CANCEL_REASONS;
  }
  return CANCEL_REASONS.filter((r) =>
    ['changed_mind', 'wrong_address', 'booked_by_mistake', 'other'].includes(r.id)
  );
};

export default CANCEL_REASONS;

