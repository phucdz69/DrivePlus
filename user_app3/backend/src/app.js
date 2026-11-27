import express from 'express';
import cors from 'cors';
import { requireAuth } from './middleware/auth.js';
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

  const auth = requireAuth(cfg, admin);
  app.use('/maps', auth, mapsRouter(goong));
  app.use('/bookings', auth, bookingsRouter(goong, admin));
  app.use('/admin', auth, adminRouter(admin));

  app.use((_req, res) => res.status(404).json({ error: 'Không có đường dẫn này' }));
  return app;
}
