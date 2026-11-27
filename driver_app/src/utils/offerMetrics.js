// Số liệu hiển thị trên lời mời chuyến. Hàm thuần để dễ kiểm thử.

// Tốc độ trung bình trong phố dùng để ước lượng thời gian đến điểm đón (đường chim bay, chỉ mang tính tham khảo).
export const AVERAGE_SPEED_KMH = 25;

export const estimateMinutes = (km, speedKmh = AVERAGE_SPEED_KMH) => {
  if (km == null || !Number.isFinite(km)) return null;
  return Math.max(1, Math.round((km / speedKmh) * 60));
};

// Thu nhập trên mỗi km của chuyến; null nếu thiếu giá hoặc quãng đường.
export const pricePerKm = (price, km) => {
  const value = Number(price);
  const distance = Number(km);
  if (!Number.isFinite(value) || !Number.isFinite(distance) || value <= 0 || distance <= 0) return null;
  return Math.round(value / distance);
};

// Đồng hồ đếm ngược: dưới 1 phút hiện giây (45s), từ 1 phút trở lên hiện phút:giây (2:30).
export const formatCountdown = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export const CAR_TYPE_LABEL = {
  motorbike: 'Xe máy',
  '4seats': 'Xe 4 chỗ',
  '7seats': 'Xe 7 chỗ',
  '16seats': 'Xe 16 chỗ',
  luxury: 'Xe cao cấp',
};
