// Tọa độ các cơ sở bảo dưỡng đối tác, sao chép từ user_app/src/data/maintenanceData.js.
// Bảng maintenance_appointments chỉ lưu center_id/tên/địa chỉ nên cần tra tọa độ ở đây để vẽ đường đi.
// Dữ liệu này là minh họa, cần thay bằng bảng cơ sở thật khi có Admin.
export const CENTERS = [
  { id: 'center_1', name: 'DrivePlus Auto Care Q7', latitude: 10.7298, longitude: 106.718 },
  { id: 'center_2', name: 'DrivePlus Service Q4', latitude: 10.7604, longitude: 106.704 },
  { id: 'center_3', name: 'DrivePlus Workshop Q1', latitude: 10.775, longitude: 106.7 },
];

export const findCenter = (centerId) => CENTERS.find((center) => center.id === centerId) ?? null;
