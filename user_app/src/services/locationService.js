import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { reverseGeocode } from './goongService';

// Theo dõi vị trí GPS liên tục của người dùng (hỗ trợ cả Web lẫn Android/iOS).
// Trả về hàm huỷ theo dõi.
export const watchUserLocation = (onUpdate, options = {}) => {
  let cancelled = false;
  let webWatchId = null;
  let nativeSub = null;

  const isWeb =
    Platform.OS === 'web' ||
    (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !Location.watchPositionAsync);

  if (isWeb && typeof navigator !== 'undefined' && navigator.geolocation?.watchPosition) {
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        onUpdate?.({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? null,
          accuracy: pos.coords.accuracy ?? null,
          timestamp: pos.timestamp ?? Date.now(),
        });
      },
      () => {},
      {
        enableHighAccuracy: true,
        maximumAge: options.maximumAge ?? 2000,
        timeout: options.timeout ?? 10000,
      }
    );

    return () => {
      cancelled = true;
      if (webWatchId != null && navigator.geolocation?.clearWatch) {
        navigator.geolocation.clearWatch(webWatchId);
      }
    };
  }

  (async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled || status !== 'granted') return;

      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation ?? Location.Accuracy.High,
          timeInterval: options.timeInterval ?? 2500,
          distanceInterval: options.distanceInterval ?? 3,
        },
        (pos) => {
          if (cancelled) return;
          onUpdate?.({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            heading: pos.coords.heading ?? null,
            accuracy: pos.coords.accuracy ?? null,
            timestamp: pos.timestamp ?? Date.now(),
          });
        }
      );

      if (cancelled) {
        sub?.remove?.();
      } else {
        nativeSub = sub;
      }
    } catch {
      // Bỏ qua lỗi quyền hoặc GPS không khả dụng
    }
  })();

  return () => {
    cancelled = true;
    nativeSub?.remove?.();
  };
};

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

// ===== Dùng cho bảo dưỡng & đăng kiểm =====

const withTimeout = (promise, ms, message) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);

export const getCurrentCoordinates = async () => {
  // Trên Web ưu tiên navigator.geolocation trước để có timeout rõ ràng và tương thích mọi trình duyệt
  if (typeof navigator !== 'undefined' && navigator.geolocation && typeof window !== 'undefined' && !Location.getLastKnownPositionAsync) {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => reject(new Error(err?.message || 'Không lấy được vị trí trình duyệt.')),
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
      );
    });
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('DrivePlus cần quyền vị trí (hoặc bạn hãy chọn địa chỉ thủ công) để tìm cơ sở gần nhất.');
  }

  try {
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000,
      requiredAccuracy: 1000,
    });
    if (last?.coords) {
      return {
        latitude: last.coords.latitude,
        longitude: last.coords.longitude,
      };
    }
  } catch {
    // Bỏ qua lỗi getLastKnownPositionAsync, thử getCurrentPositionAsync bên dưới
  }

  const position = await withTimeout(
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    7000,
    'Hết thời gian chờ tín hiệu GPS. Bạn có thể chọn địa chỉ thủ công.'
  );

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
};

export const reverseGeocodeCoordinates = async ({ latitude, longitude }) => {
  // Ưu tiên Goong Reverse Geocode (chạy được trên cả Web lẫn Android/iOS)
  try {
    const { data } = await reverseGeocode(latitude, longitude);
    if (data?.address) return data.address;
  } catch {
    // Thử fallback xuống Expo Location trên mobile
  }

  try {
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
  } catch {
    return '';
  }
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