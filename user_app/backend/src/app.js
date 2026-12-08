import express from 'express';
import cors from 'cors';
import { requireAuth } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { mapsRouter } from './routes/maps.js';
import { bookingsRouter } from './routes/bookings.js';
import { adminRouter } from './routes/admin.js';

export function createApp({ cfg, admin, goong }) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use((req, res, next) => {
    const start = Date.now();
    const urlPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
    res.on('finish', () => {
      const duration = Date.now() - start;
      let logLine = `[HTTP] ${req.method} ${urlPath} ${res.statusCode} (${duration}ms)`;
      if (res.locals?.goongError) {
        logLine += ` - Goong lỗi: ${res.locals.goongError}`;
      }
      console.log(logLine);
    });
    next();
  });

  app.get('/health', (_req, res) => res.json({ ok: true }));

  const rateLimitEnabled = cfg?.rateLimit !== false;
  const rl = cfg?.rateLimits || {};
  const windowMs = rl.windowMs || 60_000;

  const mapsLimiter = rateLimitEnabled
    ? createRateLimiter({
        windowMs,
        max: rl.mapsMax ?? 60,
        message: 'Bạn tìm kiếm bản đồ quá nhanh. Vui lòng thử lại sau ít giây.',
      })
    : (_req, _res, next) => next();

  const createBookingLimiter = rateLimitEnabled
    ? createRateLimiter({
        windowMs,
        max: rl.bookingsMax ?? 5,
        message: 'Bạn đặt chuyến quá nhanh. Vui lòng đợi một lát trước khi thử lại.',
      })
    : (_req, _res, next) => next();

  const quoteLimiter = rateLimitEnabled
    ? createRateLimiter({
        windowMs,
        max: rl.quoteMax ?? 30,
        message: 'Bạn yêu cầu báo giá quá nhanh. Vui lòng thử lại sau ít giây.',
      })
    : (_req, _res, next) => next();

  const auth = requireAuth(cfg, admin);
  app.use('/maps', auth, mapsLimiter, mapsRouter(goong));
  app.use(
    '/bookings',
    auth,
    (req, res, next) => {
      if (req.method === 'POST' && req.path === '/') {
        return createBookingLimiter(req, res, next);
      }
      if (req.method === 'POST' && (req.path === '/quote' || req.path === '/quote-hire')) {
        return quoteLimiter(req, res, next);
      }
      return next();
    },
    bookingsRouter(goong, admin),
  );
  app.use('/admin', auth, adminRouter(admin));

  app.use((_req, res) => res.status(404).json({ error: 'Không có đường dẫn này' }));
  return app;
}
