// Tính toán vị trí thuần (không phụ thuộc React/native) để dùng chung và dễ kiểm thử.

const toRad = (deg) => (deg * Math.PI) / 180;

// Khoảng cách (mét) giữa hai điểm { latitude, longitude }.
export const distanceMeters = (a, b) => {
  const earth = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(h));
};

// Hướng (độ, 0 = bắc, theo chiều kim đồng hồ) khi đi từ a tới b.
export const bearingBetween = (a, b) => {
  const y = Math.sin(toRad(b.longitude - a.longitude)) * Math.cos(toRad(b.latitude));
  const x =
    Math.cos(toRad(a.latitude)) * Math.sin(toRad(b.latitude)) -
    Math.sin(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.cos(toRad(b.longitude - a.longitude));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};

// Thiết bị không báo hướng (thường gặp trên web) thì suy ra từ hai vị trí liên tiếp.
// Di chuyển dưới 4 m coi là đứng yên, giữ hướng cũ để mũi tên không giật.
export const resolveHeading = (reported, previous, current) => {
  if (typeof reported === 'number' && Number.isFinite(reported)) return reported;
  if (!previous) return null;
  if (distanceMeters(previous, current) >= 4) return bearingBetween(previous, current);
  return previous.heading ?? null;
};
