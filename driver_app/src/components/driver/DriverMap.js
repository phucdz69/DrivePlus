import React from 'react';
import GoongMap from '../GoongMap';

// Bản đồ Goong dùng chung cho mọi nền tảng (native: WebView, web: iframe), giống user_app.
// Điểm có dạng { lat, lng }; routeLine là polyline mã hóa từ goongService.getDirections.
export default function DriverMap({ driver, pickup, destination, routeLine, follow, style }) {
  return (
    <GoongMap driver={driver} pickup={pickup} destination={destination} routeLine={routeLine} follow={follow} style={style} />
  );
}
