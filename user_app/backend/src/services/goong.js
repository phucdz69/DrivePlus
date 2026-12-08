const BASE = 'https://rsapi.goong.io';

export function makeGoong(key) {
  const get = async (path, params) => {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries({ ...params, api_key: key })) url.searchParams.set(k, v);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Goong ${r.status}`);
    return r.json();
  };
  return {
    autocomplete: (input) => get('/Place/AutoComplete', { input }),
    detail: (placeId) => get('/Place/Detail', { place_id: placeId }),
    // origin/destination dạng "lat,lng"
    direction: (origin, destination) => get('/Direction', { origin, destination, vehicle: 'car' }),
  };
}
