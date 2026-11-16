import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { resolveHeading } from '../utils/geo';

// Vị trí hiện tại của người dùng, cập nhật liên tục để mũi tên "bạn" di chuyển trên bản đồ.
// Web: dùng thẳng API của trình duyệt (expo-location trên web gộp mọi lỗi thành "chưa cấp quyền").
// Trả về { location: { lat, lng, heading, speed } | null, error: string }.
export function useMyLocation({ enabled = true } = {}) {
  const [state, setState] = useState({ location: null, error: '' });

  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    let previous = null;
    let remove = null;

    const accept = (coords, reportedHeading, speed) => {
      if (stopped) return;
      const current = { latitude: coords.latitude, longitude: coords.longitude };
      const heading = resolveHeading(reportedHeading, previous, current);
      previous = { ...current, heading };
      setState({ location: { lat: current.latitude, lng: current.longitude, heading, speed: speed ?? null }, error: '' });
    };

    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setState({ location: null, error: 'Trình duyệt không hỗ trợ định vị.' });
        return undefined;
      }
      const id = navigator.geolocation.watchPosition(
        (position) => accept(position.coords, position.coords.heading, position.coords.speed),
        (err) =>
          !stopped &&
          setState({
            location: null,
            error: err.code === 1 ? 'Bạn chưa cho phép vị trí nên chưa hiện mũi tên của bạn.' : 'Chưa xác định được vị trí của bạn.',
          }),
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 5000 }
      );
      return () => {
        stopped = true;
        navigator.geolocation.clearWatch(id);
      };
    }

    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (stopped) return;
      if (!permission.granted) {
        setState({ location: null, error: 'Bạn chưa cho phép vị trí nên chưa hiện mũi tên của bạn.' });
        return;
      }
      const subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 3000, distanceInterval: 5 },
        (position) => accept(position.coords, position.coords.heading, position.coords.speed)
      );
      if (stopped) subscription.remove();
      else remove = () => subscription.remove();
    })();

    return () => {
      stopped = true;
      remove?.();
    };
  }, [enabled]);

  return state;
}
