import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildHtml } from './goongMapHtml';

// Bản đồ Goong cho điện thoại (WebView). File này giống hệt ở user_app và driver_app.
// Props: pickup, destination ({lat,lng}), routeLine (polyline mã hóa), driver / me ({lat,lng,heading,speed}) là các mũi tên
// di chuyển mượt, follow ('driver' | 'me') để bản đồ bám theo một mũi tên.
const GoongMap = ({ pickup, destination, routeLine, driver, me, follow, style }) => {
  const webRef = useRef(null);
  const html = useMemo(() => buildHtml(), []);
  const [loaded, setLoaded] = useState(false);

  const call = (name, payload) => {
    webRef.current?.injectJavaScript(`window.${name} && window.${name}(${JSON.stringify(payload)}); true;`);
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
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        onLoadEnd={() => setLoaded(true)}
        javaScriptEnabled
        style={styles.web}
      />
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
  web: { flex: 1, backgroundColor: 'transparent' },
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
