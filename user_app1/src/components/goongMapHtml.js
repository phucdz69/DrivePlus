// HTML của bản đồ Goong dùng chung cho native (WebView) và web (iframe). File này giống hệt ở user_app và driver_app.
//
// API (gọi từ React Native qua injectJavaScript / từ iframe cha):
//   window.updateMarkers({ pickup, destination, route })  điểm đón (xanh), điểm đến (cam) và tuyến đường (polyline mã hóa)
//   window.updateDriver({ lat, lng, heading, speed } | null)  mũi tên tài xế (xanh dương), di chuyển mượt và xoay theo hướng đi
//   window.updateMe({ lat, lng, heading, speed } | null)      mũi tên của người dùng (xanh lá)
//   window.setFollow('driver' | 'me' | null)  bản đồ tự bám theo một mũi tên
//   window.fitAll()                           thu phóng để thấy mọi điểm
// Không có heading thì tự tính hướng từ hai vị trí liên tiếp.
//
// Khóa bản đồ (EXPO_PUBLIC_GOONG_MAPTILES_KEY) không hợp lệ thì tự chuyển sang bản đồ dự phòng
// (Esri) và ghi chú ở góc bản đồ, để mũi tên và tuyến đường vẫn hoạt động khi đang sửa khóa.
const MAPTILES_KEY = process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY;
const GOONG_JS = 'https://cdn.jsdelivr.net/npm/@goongmaps/goong-js@1.0.9/dist/goong-js.js';
const GOONG_CSS = 'https://cdn.jsdelivr.net/npm/@goongmaps/goong-js@1.0.9/dist/goong-js.css';

export const buildHtml = () => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<script src="${GOONG_JS}"></script>
<link href="${GOONG_CSS}" rel="stylesheet" />
<style>
html,body,#map{margin:0;padding:0;width:100%;height:100%}
#note{position:absolute;left:8px;bottom:22px;z-index:5;max-width:80%;padding:4px 8px;border-radius:6px;background:rgba(255,255,255,.92);color:#B45309;font:11px sans-serif;display:none}
.arrow{width:34px;height:34px;border-radius:50%;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center}
.arrow svg{width:22px;height:22px;transition:transform .35s linear}
</style>
</head>
<body>
<div id="map"></div>
<div id="note">Bản đồ dự phòng: khóa Goong không hợp lệ</div>
<script>
goongjs.accessToken = '${MAPTILES_KEY}';
var GOONG_STYLE = 'https://tiles.goong.io/assets/goong_map_web.json';
var FALLBACK_STYLE = {
  version: 8,
  sources: { base: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, attribution: 'Tiles © Esri' } },
  layers: [{ id: 'base', type: 'raster', source: 'base' }]
};
var map = null;
var ready = false;
var markers = [];
var pending = null;
var follow = null;
var live = { driver: null, me: null };
var COLORS = { driver: '#0047FF', me: '#16A34A' };
var queue = [];

function whenReady(fn) { if (ready) fn(); else queue.push(fn); }

// Giải mã polyline (định dạng Google, độ chính xác 5)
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

function livePoints() {
  var pts = [];
  ['driver', 'me'].forEach(function (k) { if (live[k]) pts.push([live[k].to.lng, live[k].to.lat]); });
  return pts;
}

function fitPoints(pts) {
  if (!pts.length) return;
  if (pts.length === 1) { map.flyTo({ center: pts[0], zoom: 15 }); return; }
  var b = new goongjs.LngLatBounds(pts[0], pts[0]);
  pts.forEach(function (p) { b.extend(p); });
  map.fitBounds(b, { padding: 60, duration: 500, maxZoom: 17 });
}

function apply(d) {
  markers.forEach(function (m) { m.remove(); });
  markers = [];
  var pts = [];
  if (d.pickup) {
    markers.push(new goongjs.Marker({ color: '#2563EB' }).setLngLat([d.pickup.lng, d.pickup.lat]).addTo(map));
    pts.push([d.pickup.lng, d.pickup.lat]);
  }
  if (d.destination) {
    markers.push(new goongjs.Marker({ color: '#EA580C' }).setLngLat([d.destination.lng, d.destination.lat]).addTo(map));
    pts.push([d.destination.lng, d.destination.lat]);
  }
  var line = null;
  if (d.route) { line = decode(d.route); drawRoute(line); } else { clearRoute(); }
  var base = line && line.length ? line : pts;
  fitPoints(base.concat(livePoints()));
}

// Hướng (độ, 0 = bắc) từ điểm a tới điểm b
function bearing(a, b) {
  var r = Math.PI / 180;
  var y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
  var x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

function metersBetween(a, b) {
  var r = Math.PI / 180, R = 6371000;
  var dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function makeArrow(color) {
  var el = document.createElement('div');
  el.className = 'arrow';
  el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2 L20 21 L12 17 L4 21 Z" fill="' + color + '"/></svg>';
  return el;
}

// Di chuyển mũi tên mượt tới vị trí mới (nội suy ~0,9 giây) và xoay theo hướng đi.
function moveLive(key, d) {
  if (!d) {
    if (live[key]) { live[key].marker.remove(); live[key] = null; }
    return;
  }
  var target = { lat: d.lat, lng: d.lng };
  var s = live[key];
  if (!s) {
    var el = makeArrow(COLORS[key]);
    var marker = new goongjs.Marker({ element: el }).setLngLat([target.lng, target.lat]).addTo(map);
    live[key] = { marker: marker, el: el, from: target, to: target, start: 0, heading: typeof d.heading === 'number' ? d.heading : 0, current: target };
    setHeading(key, live[key].heading);
    fitPoints(livePoints().concat(markers.map(function (m) { var p = m.getLngLat(); return [p.lng, p.lat]; })));
    return;
  }
  var moved = metersBetween(s.to, target);
  var hasHeading = typeof d.heading === 'number' && isFinite(d.heading) && (typeof d.speed !== 'number' || d.speed > 0.5);
  if (hasHeading) s.heading = d.heading;
  else if (moved > 3) s.heading = bearing(s.to, target);
  setHeading(key, s.heading);
  s.from = s.current;
  s.to = target;
  s.start = performance.now();
  requestAnimationFrame(function step(now) { tick(key, now, step); });
}

function setHeading(key, deg) {
  var svg = live[key] && live[key].el.querySelector('svg');
  if (svg) svg.style.transform = 'rotate(' + deg + 'deg)';
}

function tick(key, now, step) {
  var s = live[key];
  if (!s) return;
  var t = Math.min((now - s.start) / 900, 1);
  s.current = { lat: s.from.lat + (s.to.lat - s.from.lat) * t, lng: s.from.lng + (s.to.lng - s.from.lng) * t };
  s.marker.setLngLat([s.current.lng, s.current.lat]);
  if (follow === key) map.easeTo({ center: [s.current.lng, s.current.lat], duration: 0 });
  if (t < 1) requestAnimationFrame(function (n) { step(n, step); });
}

function start(style, isFallback) {
  map = new goongjs.Map({ container: 'map', style: style, center: [106.6983, 10.7721], zoom: 12 });
  if (isFallback) document.getElementById('note').style.display = 'block';
  // Sẵn sàng khi style đã nạp (không chờ tải xong các ô bản đồ, vì ô chậm không được chặn mũi tên và tuyến đường).
  var started = false;
  function onReady() {
    if (started) return;
    started = true;
    ready = true;
    queue.splice(0).forEach(function (fn) { fn(); });
  }
  map.on('style.load', onReady);
  map.on('load', onReady);
}

// Thử style của Goong trước; khóa lỗi (403) hoặc mất mạng thì dùng bản đồ dự phòng.
fetch(GOONG_STYLE + '?api_key=' + goongjs.accessToken)
  .then(function (res) { start(res.ok ? GOONG_STYLE : FALLBACK_STYLE, !res.ok); })
  .catch(function () { start(FALLBACK_STYLE, true); });

window.updateMarkers = function (d) { pending = d; whenReady(function () { apply(pending); }); };
window.updateDriver = function (d) { whenReady(function () { moveLive('driver', d); }); };
window.updateMe = function (d) { whenReady(function () { moveLive('me', d); }); };
window.setFollow = function (f) { follow = f || null; };
window.fitAll = function () {
  whenReady(function () {
    fitPoints(livePoints().concat(markers.map(function (m) { var p = m.getLngLat(); return [p.lng, p.lat]; })));
  });
};
</script>
</body>
</html>`;
