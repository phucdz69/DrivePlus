import { Router } from 'express';

// App gọi backend, backend giữ key Goong. Sau này bỏ EXPO_PUBLIC_GOONG_API_KEY khỏi app.
export function mapsRouter(goong) {
  const r = Router();
  const wrap = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (e) {
      res.locals.goongError = e.message || 'Lỗi không xác định';
      res.status(502).json({ error: e.message });
    }
  };
  r.get('/autocomplete', wrap((req) => goong.autocomplete(String(req.query.input ?? ''))));
  r.get('/place', wrap((req) => goong.detail(String(req.query.place_id ?? ''))));
  r.get('/direction', wrap((req) => goong.direction(String(req.query.origin), String(req.query.destination))));
  return r;
}
