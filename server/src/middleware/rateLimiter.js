/**
 * Creates a sliding-window rate limiter middleware (default: 5 requests / 10 seconds).
 */
export function createSlidingWindowLimiter({
  maxRequests = 5,
  windowMs = 10_000,
  keyFn = (req) => req.user?.id || req.ip,
} = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const key = keyFn(req);
    const now = Date.now();
    const cutoff = now - windowMs;

    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const oldestInWindow = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: `Rate limit exceeded. Maximum ${maxRequests} messages per ${Math.round(
          windowMs / 1000
        )} seconds.`,
        retryAfterSeconds,
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}
