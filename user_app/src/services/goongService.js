import { request as apiRequest } from './apiClient';

const API_KEY = process.env.EXPO_PUBLIC_GOONG_API_KEY;
const BASE_URL = 'https://rsapi.goong.io';

if (!API_KEY) {
  throw new Error('Missing Goong key: check .env and restart with npx expo start -c');
}

// Gọi trực tiếp Goong RSAPI (dùng cho getPlaceDetail và reverseGeocode)
const request = async (path, params) => {
  try {
    const query = new URLSearchParams({ ...params, api_key: API_KEY }).toString();
    const res = await fetch(`${BASE_URL}${path}?${query}`);
    const json = await res.json();
    if (!res.ok) {
      return { data: null, error: new Error(json?.error_message || `Goong lỗi ${res.status}`) };
    }
    return { data: json, error: null };
  } catch (e) {
    return { data: null, error: e };
  }
};

// Gợi ý địa chỉ khi người dùng gõ (ưu tiên Backend /maps/autocomplete, tự fallback trực tiếp Goong nếu Backend đang ngủ)
export const autocomplete = async (input) => {
  const trimmed = input?.trim();
  if (!trimmed || trimmed.length < 3) return { data: [], error: null };
  const { data, error } = await apiRequest('/maps/autocomplete', {
    params: { input: trimmed },
    timeoutMs: 2500,
  });

  let predictions = data?.predictions;
  if (error && API_KEY) {
    const direct = await request('/Place/AutoComplete', { input: trimmed, limit: 8 });
    if (!direct.error && Array.isArray(direct.data?.predictions)) {
      predictions = direct.data.predictions;
    } else {
      return { data: [], error };
    }
  } else if (error) {
    return { data: [], error };
  }

  const list = (predictions ?? []).map((p) => ({
    placeId: p.place_id,
    description: p.description,
  }));
  return { data: list, error: null };
};

// Lấy toạ độ và địa chỉ đầy đủ từ placeId
export const getPlaceDetail = async (placeId) => {
  const { data, error } = await request('/Place/Detail', { place_id: placeId });
  if (error) return { data: null, error };
  const r = data.result;
  if (!r?.geometry?.location) {
    return { data: null, error: new Error('Không lấy được toạ độ') };
  }
  return {
    data: {
      address: r.formatted_address || r.name,
      lat: r.geometry.location.lat,
      lng: r.geometry.location.lng,
    },
    error: null,
  };
};

// Tính quãng đường (km) và thời gian (phút) giữa 2 điểm (ưu tiên Backend, fallback Goong trực tiếp nếu Backend đang khởi động)
export const getDirections = async (from, to) => {
  const origin = `${from.lat},${from.lng}`;
  const destination = `${to.lat},${to.lng}`;
  let { data, error } = await apiRequest('/maps/direction', {
    params: { origin, destination },
    timeoutMs: 4000,
  });

  if (error && API_KEY) {
    const direct = await request('/Direction', { origin, destination, vehicle: 'car' });
    if (!direct.error && direct.data?.routes?.[0]?.legs?.[0]) {
      data = direct.data;
      error = null;
    }
  }

  if (error) return { data: null, error };
  const leg = data?.routes?.[0]?.legs?.[0];
  if (!leg) return { data: null, error: new Error('Không tìm được đường đi') };
  return {
    data: {
      distanceKm: Math.round((leg.distance.value / 1000) * 10) / 10,
      durationMin: Math.round(leg.duration.value / 60),
      polyline: data?.routes?.[0]?.overview_polyline?.points ?? null,
    },
    error: null,
  };
};

// Đổi toạ độ thành địa chỉ chữ
export const reverseGeocode = async (lat, lng) => {
  const { data, error } = await request('/Geocode', { latlng: `${lat},${lng}` });
  if (error) return { data: null, error };
  const first = data.results?.[0];
  if (!first) return { data: null, error: new Error('Không tìm thấy địa chỉ') };
  return { data: { address: first.formatted_address }, error: null };
};

const haversineKm = (from, to) => {
  if (!from || !to || from.latitude == null || to.latitude == null) return Infinity;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(to.latitude - from.latitude);
  const dLng = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const fetchPredictions = async (input, coords, radiusKm) => {
  const params = { input, limit: 10, more_compound: true };
  if (coords?.latitude != null && coords?.longitude != null) {
    params.location = `${coords.latitude},${coords.longitude}`;
    if (radiusKm != null) params.radius = radiusKm;
  }
  const { data } = await request('/Place/AutoComplete', params);
  return Array.isArray(data?.predictions) ? data.predictions : [];
};

// Tìm kiếm trung tâm đăng kiểm hoặc gara bảo dưỡng thực tế quanh GPS hoặc theo tỉnh/thành phố qua Goong Places.
// Lưu ý: tham số `radius` của Goong /Place/AutoComplete tính theo KILÔMÉT (km), không phải mét.
export const searchServiceCenters = async (serviceType, queryText, coords = null, areaHint = '') => {
  const isInspection = serviceType === 'inspection';
  const clean = String(queryText || '').trim();
  const lower = clean.toLowerCase();
  const hint = String(areaHint || '').trim();

  let predictions = [];
  if (clean) {
    const input = isInspection
      ? lower.includes('đăng kiểm') || lower.includes('dang kiem')
        ? clean
        : `Trung tâm đăng kiểm ${clean}`
      : lower.includes('bảo dưỡng') ||
          lower.includes('bao duong') ||
          lower.includes('gara') ||
          lower.includes('sửa xe') ||
          lower.includes('ô tô')
        ? clean
        : `Gara bảo dưỡng ô tô ${clean}`;
    predictions = await fetchPredictions(input, coords, null);
  } else {
    const queries = isInspection
      ? hint
        ? ['Trung tâm đăng kiểm', `Trung tâm đăng kiểm ${hint}`]
        : ['Trung tâm đăng kiểm']
      : hint
        ? [`Gara ô tô ${hint}`, `Bảo dưỡng ô tô ${hint}`, 'Gara ô tô']
        : ['Gara ô tô', 'Bảo dưỡng sửa chữa ô tô'];

    // Tìm bán kính gần (15 km) trước; nếu không có mới nới rộng lên 45 km.
    for (const radiusKm of [15, 45]) {
      const batches = await Promise.all(queries.map((q) => fetchPredictions(q, coords, radiusKm)));
      const merged = [];
      const seenIds = new Set();
      for (const batch of batches) {
        for (const pred of batch) {
          if (pred?.place_id && !seenIds.has(pred.place_id)) {
            seenIds.add(pred.place_id);
            merged.push(pred);
          }
        }
      }
      predictions = merged;
      if (predictions.length > 0) break;
    }
  }

  if (!predictions.length) {
    return { data: [], error: null };
  }

  const topPredictions = predictions.slice(0, 12);
  const details = await Promise.all(
    topPredictions.map(async (pred) => {
      const detailRes = await request('/Place/Detail', { place_id: pred.place_id });
      const r = detailRes.data?.result;
      if (!r?.geometry?.location) return null;
      const mainTitle =
        pred.structured_formatting?.main_text ||
        r.name ||
        pred.description?.split(',')[0] ||
        (isInspection ? 'Trung tâm Đăng kiểm' : 'Gara Bảo dưỡng ô tô');
      return {
        id: `goong_${pred.place_id}`,
        name: mainTitle,
        address: r.formatted_address || pred.description || '',
        city: pred.compound?.province || '',
        service_scope: [isInspection ? 'inspection' : 'periodic'],
        latitude: r.geometry.location.lat,
        longitude: r.geometry.location.lng,
        rating: '4.8',
        fromGoong: true,
      };
    })
  );

  let results = details.filter(Boolean);
  if (coords?.latitude != null && coords?.longitude != null) {
    results.sort((a, b) => haversineKm(coords, a) - haversineKm(coords, b));
    if (!clean) {
      const nearby = results.filter((item) => haversineKm(coords, item) <= 50);
      if (nearby.length > 0) results = nearby;
    }
  }

  return { data: results, error: null };
};

export const searchInspectionCenters = (queryText, coords = null) =>
  searchServiceCenters('inspection', queryText, coords);