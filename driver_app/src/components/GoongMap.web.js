import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { buildHtml } from './goongMapHtml';

// Bản đồ Goong cho web: chạy goong-js trong một iframe (react-native-webview không hỗ trợ web).
// File này giống hệt ở user_app và driver_app. Cùng props với GoongMap.js.
// iframe srcDoc cùng origin với trang nên gọi thẳng các hàm window.updateMarkers / updateDriver / updateMe bên trong.
const GoongMap = ({ pickup, destination, routeLine, driver, me, follow, style }) => {
  const frameRef = useRef(null);
  const html = useMemo(() => buildHtml(), []);
  const [loaded, setLoaded] = useState(false);

  const call = (name, payload) => {
    const win = frameRef.current?.contentWindow;
    if (win && typeof win[name] === 'function') win[name](payload);
  };

  const driverKey = driver ? `${driver.lat},${driver.lng},${driver.heading ?? ''}` : null;
  const meKey = me ? `${me.lat},${me.lng},${me.heading ?? ''}` : null;

  // Điểm đón/đến/tuyến đổi thì vẽ lại và thu phóng.
  useEffect(() => {
    if (loaded) call('updateMarkers', { pickup, destination, route: routeLine ?? null });
  }, [loaded, pickup, destination, routeLine]);

  // Vị trí đổi thì chỉ dời mũi tên, không đụng tới khung nhìn.
  useEffect(() => {
    if (loaded) call('updateDriver', driver ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, driverKey]);

  useEffect(() => {
    if (loaded) call('updateMe', me ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, meKey]);

  useEffect(() => {
    if (loaded) call('setFollow', follow ?? null);
  }, [loaded, follow]);

  return (
    <View style={[styles.wrap, style]}>
      {React.createElement('iframe', {
        ref: frameRef,
        title: 'Bản đồ Goong',
        srcDoc: html,
        onLoad: () => setLoaded(true),
        style: { border: 0, width: '100%', height: '100%', display: 'block' },
      })}
      {!loaded && (
        <View style={styles.placeholder} pointerEvents="none">
          <ActivityIndicator color="#2563EB" />
          <Text style={styles.placeholderText}>Đang tải bản đồ…</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: '#F1F5F9' },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    gap: 8,
  },
  placeholderText: { fontSize: 12, color: '#64748B' },
});

export default GoongMap;
