import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

const MAPTILES_KEY = process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY;
const GOONG_JS = 'https://cdn.jsdelivr.net/npm/@goongmaps/goong-js@1.0.9/dist/goong-js.js';
const GOONG_CSS = 'https://cdn.jsdelivr.net/npm/@goongmaps/goong-js@1.0.9/dist/goong-js.css';

const buildHtml = () => `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<script src="${GOONG_JS}"></script>
<link href="${GOONG_CSS}" rel="stylesheet" />
<style>html,body,#map{margin:0;padding:0;width:100%;height:100%}</style>
</head>
<body>
<div id="map"></div>
<script>
goongjs.accessToken = '${MAPTILES_KEY}';
var map = new goongjs.Map({
  container: 'map',
  style: 'https://tiles.goong.io/assets/goong_map_web.json',
  center: [105.8342, 21.0278],
  zoom: 12
});
var markers = [];
var ready = false;
var pending = null;

function decode(str) {
  var i = 0, lat = 0, lng = 0, coords = [];
  while (i < str.length) {
    var b, shift = 0, result = 0;
    do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

function drawRoute(coords) {
  var data = { type: 'Feature', geometry: { type: 'LineString', coordinates: coords } };
  if (map.getSource('route')) {
    map.getSource('route').setData(data);
  } else {
    map.addSource('route', { type: 'geojson', data: data });
    map.addLayer({
      id: 'route', type: 'line', source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#2563EB', 'line-width': 5 }
    });
  }
}

function clearRoute() {
  if (map.getSource('route')) {
    map.getSource('route').setData({ type: 'FeatureCollection', features: [] });
  }
}

function apply(d) {
  markers.forEach(function (m) { m.remove(); });
  markers = [];
  var pts = [];
  var PICKUP_LABELS = ['A', 'B', 'C', 'D'];

  if (Array.isArray(d.pickups) && d.pickups.length > 0) {
    d.pickups.forEach(function (p, idx) {
      if (p && p.lat != null && p.lng != null) {
        var el = document.createElement('div');
        el.className = 'pickup-marker';
        el.style.width = '24px';
        el.style.height = '24px';
        el.style.borderRadius = '12px';
        el.style.backgroundColor = '#16A34A';
        el.style.color = '#FFFFFF';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.justifyContent = 'center';
        el.style.fontWeight = 'bold';
        el.style.fontSize = '12px';
        el.style.boxShadow = '0 2px 4px rgba(0,0,0,0.3)';
        el.style.border = '2px solid #FFFFFF';
        el.innerText = PICKUP_LABELS[idx] || ('' + (idx + 1));
        markers.push(new goongjs.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map));
        pts.push([p.lng, p.lat]);
      }
    });
  } else if (d.pickup) {
    var el = document.createElement('div');
    el.className = 'pickup-marker';
    el.style.width = '24px';
    el.style.height = '24px';
    el.style.borderRadius = '12px';
    el.style.backgroundColor = '#16A34A';
    el.style.color = '#FFFFFF';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.fontWeight = 'bold';
    el.style.fontSize = '12px';
    el.style.boxShadow = '0 2px 4px rgba(0,0,0,0.3)';
    el.style.border = '2px solid #FFFFFF';
    el.innerText = 'A';
    markers.push(new goongjs.Marker({ element: el }).setLngLat([d.pickup.lng, d.pickup.lat]).addTo(map));
    pts.push([d.pickup.lng, d.pickup.lat]);
  }

  if (Array.isArray(d.destinations) && d.destinations.length > 0) {
    d.destinations.forEach(function (dst, idx) {
      if (dst && dst.lat != null && dst.lng != null) {
        var el = document.createElement('div');
        el.className = 'dest-marker';
        el.style.width = '24px';
        el.style.height = '24px';
        el.style.borderRadius = '12px';
        el.style.backgroundColor = '#EA580C';
        el.style.color = '#FFFFFF';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.justifyContent = 'center';
        el.style.fontWeight = 'bold';
        el.style.fontSize = '12px';
        el.style.boxShadow = '0 2px 4px rgba(0,0,0,0.3)';
        el.style.border = '2px solid #FFFFFF';
        el.innerText = '' + (idx + 1);
        markers.push(new goongjs.Marker({ element: el }).setLngLat([dst.lng, dst.lat]).addTo(map));
        pts.push([dst.lng, dst.lat]);
      }
    });
  } else if (d.destination) {
    markers.push(new goongjs.Marker({ color: '#EA580C' }).setLngLat([d.destination.lng, d.destination.lat]).addTo(map));
    pts.push([d.destination.lng, d.destination.lat]);
  }

  if (d.driver && d.driver.lat != null && d.driver.lng != null) {
    var dEl = document.createElement('div');
    dEl.style.width = '24px';
    dEl.style.height = '24px';
    dEl.style.borderRadius = '12px';
    dEl.style.backgroundColor = '#2563EB';
    dEl.style.border = '2px solid #FFFFFF';
    dEl.style.boxShadow = '0 2px 6px rgba(0,0,0,0.4)';
    dEl.style.display = 'flex';
    dEl.style.alignItems = 'center';
    dEl.style.justifyContent = 'center';
    dEl.innerHTML = '🚗';
    markers.push(new goongjs.Marker({ element: dEl }).setLngLat([d.driver.lng, d.driver.lat]).addTo(map));
    pts.push([d.driver.lng, d.driver.lat]);
  }

  var lines = [];
  if (Array.isArray(d.route)) {
    d.route.forEach(function (r) {
      if (typeof r === 'string' && r.length > 0) {
        var c = decode(r);
        if (c.length > 0) {
          if (lines.length > 0) {
            var last = lines[lines.length - 1];
            var first = c[0];
            if (Math.abs(last[0] - first[0]) < 1e-6 && Math.abs(last[1] - first[1]) < 1e-6) {
              c = c.slice(1);
            }
          }
          lines = lines.concat(c);
        }
      }
    });
  } else if (typeof d.route === 'string' && d.route.length > 0) {
    lines = decode(d.route);
  }

  if (lines.length > 0) {
    drawRoute(lines);
  } else {
    clearRoute();
  }

  var all = lines.length > 0 ? lines.concat(pts) : pts;
  if (all.length >= 2) {
    var b = new goongjs.LngLatBounds(all[0], all[0]);
    all.forEach(function (p) { b.extend(p); });
    map.fitBounds(b, { padding: 60, duration: 500 });
  } else if (all.length === 1) {
    map.flyTo({ center: all[0], zoom: 15 });
  }
}

map.on('load', function () {
  ready = true;
  if (pending) apply(pending);
});

window.updateMarkers = function (d) {
  if (ready) apply(d); else pending = d;
};
</script>
</body>
</html>`;

const GoongMap = ({ pickup, pickups, destination, destinations, driver, routeLine, style }) => {
  const frameRef = useRef(null);
  const html = useMemo(() => buildHtml(), []);
  const [loaded, setLoaded] = useState(false);

  const send = () => {
    const payload = {
      pickup,
      pickups: pickups ?? (pickup ? [pickup] : []),
      destination,
      destinations: destinations ?? (destination ? [destination] : []),
      driver,
      route: routeLine ?? null,
    };
    const win = frameRef.current?.contentWindow;
    if (win && typeof win.updateMarkers === 'function') {
      win.updateMarkers(payload);
    }
  };

  useEffect(() => {
    if (loaded) send();
  }, [
    loaded,
    pickup?.lat,
    pickup?.lng,
    JSON.stringify(pickups),
    destination?.lat,
    destination?.lng,
    JSON.stringify(destinations),
    driver?.lat,
    driver?.lng,
    JSON.stringify(routeLine),
  ]);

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
