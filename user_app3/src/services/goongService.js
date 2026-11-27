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

// Gợi ý địa chỉ khi người dùng gõ (gọi qua Backend /maps/autocomplete)
export const autocomplete = async (input) => {
  if (!input || input.trim().length < 3) return { data: [], error: null };
  const { data, error } = await apiRequest('/maps/autocomplete', {
    params: { input: input.trim() },
  });
  if (error) return { data: [], error };
  const list = (data?.predictions ?? []).map((p) => ({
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

// Tính quãng đường (km) và thời gian (phút) giữa 2 điểm (gọi qua Backend /maps/direction)
export const getDirections = async (from, to) => {
  const { data, error } = await apiRequest('/maps/direction', {
    params: {
      origin: `${from.lat},${from.lng}`,
      destination: `${to.lat},${to.lng}`,
    },
  });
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

// Tìm kiếm trung tâm đăng kiểm hoặc gara bảo dưỡng thực tế ở bất kỳ tỉnh/thành phố nào qua Goong Places
export const searchServiceCenters = async (serviceType, queryText, coords = null) => {
  const isInspection = serviceType === 'inspection';
  const clean = String(queryText || '').trim();
  const lower = clean.toLowerCase();

  let input;
  if (isInspection) {
    input = clean
      ? lower.includes('đăng kiểm') || lower.includes('dang kiem')
        ? clean
        : `Trung tâm đăng kiểm ${clean}`
      : 'Trung tâm đăng kiểm';
  } else {
    input = clean
      ? lower.includes('bảo dưỡng') ||
        lower.includes('bao duong') ||
        lower.includes('gara') ||
        lower.includes('sửa xe') ||
        lower.includes('ô tô')
        ? clean
        : `Gara bảo dưỡng ô tô ${clean}`
      : 'Gara bảo dưỡng sửa chữa ô tô';
  }

  const params = { input, limit: 8 };
  if (coords?.latitude != null && coords?.longitude != null) {
    params.location = `${coords.latitude},${coords.longitude}`;
    if (!clean) params.radius = 60000;
  }

  const { data, error } = await request('/Place/AutoComplete', params);
  if (error || !Array.isArray(data?.predictions)) {
    return { data: [], error: error || null };
  }

  const topPredictions = data.predictions.slice(0, 6);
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

  return { data: details.filter(Boolean), error: null };
};

export const searchInspectionCenters = (queryText, coords = null) =>
  searchServiceCenters('inspection', queryText, coords);