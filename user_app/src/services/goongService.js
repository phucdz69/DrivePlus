const API_KEY = process.env.EXPO_PUBLIC_GOONG_API_KEY;
const BASE_URL = 'https://rsapi.goong.io';

export const isGoongConfigured = Boolean(API_KEY);

const missingGoongKeyMessage =
  'Goong chưa được cấu hình. Thêm EXPO_PUBLIC_GOONG_API_KEY vào .env, rồi chạy npx expo start -c.';

const unavailableGoongError = (operation = 'Gọi API Goong') =>
  new Error(`${operation} cần key Goong. ${missingGoongKeyMessage}`);

// Gọi Goong, trả về { data, error } giống kiểu của Supabase
const request = async (path, params) => {
  if (!API_KEY) {
    return { data: null, error: unavailableGoongError('Lấy dữ liệu từ Goong') };
  }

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

// Gợi ý địa chỉ khi người dùng gõ
export const autocomplete = async (input) => {
  if (!input || input.trim().length < 3) return { data: [], error: null };
  const { data, error } = await request('/Place/AutoComplete', {
    input: input.trim(),
    limit: 5,
  });
  if (error) return { data: [], error };
  const list = (data.predictions ?? []).map((p) => ({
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

// Tính quãng đường (km) và thời gian (phút) giữa 2 điểm
export const getDirections = async (from, to) => {
  const { data, error } = await request('/Direction', {
    origin: `${from.lat},${from.lng}`,
    destination: `${to.lat},${to.lng}`,
    vehicle: 'car',
  });
  if (error) return { data: null, error };
  const leg = data.routes?.[0]?.legs?.[0];
  if (!leg) return { data: null, error: new Error('Không tìm được đường đi') };
  return {
    data: {
      distanceKm: Math.round((leg.distance.value / 1000) * 10) / 10,
      durationMin: Math.round(leg.duration.value / 60),
      polyline: data.routes[0].overview_polyline?.points ?? null,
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