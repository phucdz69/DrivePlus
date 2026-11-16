import * as Location from 'expo-location';
import { reverseGeocode } from './goongService';

// ===== Dùng cho đặt xe / thuê tài xế / xe sân bay (Goong) =====

// onCoords được gọi ngay khi có toạ độ (vị trí cũ gần đây trước, vị trí mới sau)
// Trả về { data: { address, lat, lng }, error } khi đã đổi xong ra địa chỉ chữ
export const getCurrentPlace = async (onCoords) => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return { data: null, error: new Error('Chưa cấp quyền vị trí') };
    }

    // 1. Vị trí đã biết gần đây: trả về gần như tức thì để ghim hiện sớm
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 2 * 60 * 1000,
      requiredAccuracy: 200,
    });
    if (last) {
      onCoords?.({ lat: last.coords.latitude, lng: last.coords.longitude });
    }

    // 2. Vị trí mới, độ chính xác cao
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const { latitude: lat, longitude: lng } = pos.coords;
    onCoords?.({ lat, lng });

    // 3. Đổi ra địa chỉ chữ (không chặn phần ghim ở trên)
    const { data } = await reverseGeocode(lat, lng);
    return {
      data: { address: data?.address ?? 'Vị trí của bạn', lat, lng },
      error: null,
    };
  } catch (e) {
    return { data: null, error: e };
  }
};

// ===== Dùng cho bảo dưỡng =====

export const getCurrentCoordinates = async () => {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('DrivePlus cần quyền vị trí để tìm cơ sở sửa chữa gần bạn.');
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
};

export const reverseGeocodeCoordinates = async ({ latitude, longitude }) => {
  const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
  if (!place) return '';

  return [
    place.name,
    place.street,
    place.district,
    place.city,
  ]
    .filter(Boolean)
    .filter((value, index, values) => values.indexOf(value) === index)
    .join(', ');
};

export const getDistanceKm = (from, to) => {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};