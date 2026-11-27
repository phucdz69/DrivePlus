// Toạ độ sân bay là số xấp xỉ từ trí nhớ của tôi, chưa kiểm chứng từng sân bay.
// Đủ để tìm sân bay gần nhất và đặt ghim; nếu thấy ghim lệch, chỉnh số tại đây.
export const AIRPORTS = [
  { city: 'Bà Rịa - Vũng Tàu', name: 'Côn Đảo', code: 'VCS', lat: 8.7318, lng: 106.633 },
  { city: 'Bình Định', name: 'Phù Cát', code: 'UIH', lat: 13.955, lng: 109.042 },
  { city: 'Cần Thơ', name: 'Cần Thơ', code: 'VCA', lat: 10.0851, lng: 105.7117 },
  { city: 'Đà Nẵng', name: 'Sân bay Quốc tế Đà Nẵng', code: 'DAD', lat: 16.0439, lng: 108.1993 },
  { city: 'Đắk Lắk', name: 'Buôn Ma Thuột', code: 'BMV', lat: 12.6683, lng: 108.12 },
  { city: 'Điện Biên', name: 'Điện Biên Phủ', code: 'DIN', lat: 21.3975, lng: 103.0078 },
  { city: 'Gia Lai', name: 'Pleiku', code: 'PXU', lat: 14.0045, lng: 108.0172 },
  { city: 'Hà Nội', name: 'Nội Bài', code: 'HAN', lat: 21.2212, lng: 105.8072 },
  { city: 'Hải Phòng', name: 'Cát Bi', code: 'HPH', lat: 20.8194, lng: 106.7249 },
  { city: 'Khánh Hòa', name: 'Cam Ranh', code: 'CXR', lat: 11.9982, lng: 109.2194 },
  { city: 'Kiên Giang', name: 'Phú Quốc', code: 'PQC', lat: 10.1698, lng: 103.9931 },
  { city: 'Kiên Giang', name: 'Rạch Giá', code: 'VKG', lat: 9.958, lng: 105.1328 },
  { city: 'Lâm Đồng', name: 'Liên Khương', code: 'DLI', lat: 11.75, lng: 108.367 },
  { city: 'Nghệ An', name: 'Vinh', code: 'VII', lat: 18.7376, lng: 105.6708 },
  { city: 'Phú Yên', name: 'Tuy Hòa', code: 'TBB', lat: 13.0496, lng: 109.334 },
  { city: 'Quảng Bình', name: 'Đồng Hới', code: 'VDH', lat: 17.515, lng: 106.5906 },
  { city: 'Quảng Nam', name: 'Chu Lai', code: 'VCL', lat: 15.4067, lng: 108.706 },
  { city: 'Quảng Ninh', name: 'Vân Đồn', code: 'VDO', lat: 21.1178, lng: 107.4142 },
  { city: 'Thanh Hóa', name: 'Thọ Xuân', code: 'THD', lat: 19.9017, lng: 105.4678 },
  { city: 'Thành phố Hồ Chí Minh', name: 'Tân Sơn Nhất', code: 'SGN', lat: 10.8188, lng: 106.652 },
  { city: 'Thừa Thiên Huế', name: 'Phú Bài', code: 'HUI', lat: 16.4015, lng: 107.7026 },
].sort((a, b) => a.city.localeCompare(b.city, 'vi'));

export const DEFAULT_AIRPORT = AIRPORTS.find((a) => a.code === 'SGN');

const toRad = (deg) => (deg * Math.PI) / 180;

// Khoảng cách đường chim bay giữa 2 toạ độ (km)
const distanceKm = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

// Sân bay gần toạ độ cho trước nhất: { airport, distanceKm }
export const findNearestAirport = (lat, lng) => {
  let best = null;
  for (const airport of AIRPORTS) {
    const d = distanceKm(lat, lng, airport.lat, airport.lng);
    if (!best || d < best.distanceKm) best = { airport, distanceKm: d };
  }
  return best;
};

// Tên đầy đủ để hiển thị và lưu, ví dụ: "Sân bay Nội Bài (HAN)"
export const airportLabel = (a) =>
  a.name.startsWith('Sân bay') ? `${a.name} (${a.code})` : `Sân bay ${a.name} (${a.code})`;