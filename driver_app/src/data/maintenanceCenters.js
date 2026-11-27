// Tọa độ các cơ sở bảo dưỡng & đăng kiểm đối tác, đồng bộ với bảng public.maintenance_centers.
export const CENTERS = [
  { id: 'center_1', name: 'DrivePlus Auto Care Q7', latitude: 10.7298, longitude: 106.718 },
  { id: 'center_2', name: 'DrivePlus Service Q4', latitude: 10.7604, longitude: 106.704 },
  { id: 'center_3', name: 'DrivePlus Workshop Q1', latitude: 10.775, longitude: 106.7 },
  { id: 'center_4', name: 'Trung tâm Đăng kiểm 50-03V TP.HCM', latitude: 10.8695, longitude: 106.7372 },
  { id: 'center_hn_1', name: 'DrivePlus Auto Care Cầu Giấy', latitude: 21.0285, longitude: 105.7782 },
  { id: 'center_hn_2', name: 'DrivePlus Service Hai Bà Trưng', latitude: 21.0086, longitude: 105.8569 },
  { id: 'center_hn_3', name: 'Trung tâm Đăng kiểm 29-03V Hà Nội', latitude: 21.028, longitude: 105.8037 },
  { id: 'center_dn_1', name: 'DrivePlus Care Hải Châu', latitude: 16.0471, longitude: 108.2097 },
];

export const findCenter = (centerId) => CENTERS.find((center) => center.id === centerId) ?? null;
