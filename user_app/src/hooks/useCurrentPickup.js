import { useEffect } from 'react';
import { getCurrentPlace } from '../services/locationService';

// Lấy GPS khi mở màn.
// shouldSkip(): trả true nếu người dùng đã tự chọn điểm đón (không ghi đè)
// onCoords(coords): có toạ độ thì gọi ngay (để hiện ghim sớm)
// onAddress(address, coords): có địa chỉ chữ thì gọi sau
export const useCurrentPickup = ({ shouldSkip, onCoords, onAddress }) => {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await getCurrentPlace((coords) => {
        if (cancelled || shouldSkip()) return;
        onCoords(coords);
      });
      if (cancelled || !data || shouldSkip()) return;
      onAddress(data.address, { lat: data.lat, lng: data.lng });
    })();
    return () => {
      cancelled = true;
    };
  }, []);
};