const PRUNE_EVERY_N_CALLS = 100;

/**
 * Middleware giới hạn tần suất request theo user (hoặc IP) dùng sliding-window trên bộ nhớ.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 10,
  message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
  keyGenerator,
} = {}) {
  const hits = new Map();
  let calls = 0;

  const prune = (now) => {
    const cutoff = now - windowMs;
    for (const [k, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(k);
      else hits.set(k, fresh);
    }
  };

  function middleware(req, res, next) {
    const now = Date.now();
    calls += 1;
    if (calls % PRUNE_EVERY_N_CALLS === 0) prune(now);

    const key = String(
      (typeof keyGenerator === 'function' ? keyGenerator(req) : null) ||
        req.user?.id ||
        req.ip ||
        'anonymous',
    );
    const cutoff = now - windowMs;
    const recent = (hits.get(key) || []).filter((t) => t > cutoff);

    if (recent.length >= max) {
      hits.set(key, recent);
      const oldestMs = recent[0] ?? now;
      const retrySec = Math.max(1, Math.ceil((oldestMs + windowMs - now) / 1000));
      res.set('Retry-After', String(retrySec));
      return res.status(429).json({
        error: message,
        code: 'RATE_LIMITED',
        retry_after_seconds: retrySec,
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  }

  middleware.reset = () => hits.clear();
  return middleware;
}
