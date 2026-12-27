/**
 * Creates a sliding-window rate limiter middleware (default: 5 requests / 10 seconds).
 * Uses a Redis sorted set when `redisClient` is provided so limits are shared
 * across multiple server instances; falls back to an in-memory map otherwise.
 */
export function createSlidingWindowLimiter({
  maxRequests = 5,
  windowMs = 10_000,
  keyFn = (req) => req.user?.id || req.ip,
  redisClient = null,
} = {}) {
  const hits = new Map();

  return async function rateLimitMiddleware(req, res, next) {
    const key = String(keyFn(req));
    const now = Date.now();
    const cutoff = now - windowMs;

    if (redisClient) {
      try {
        const redisKey = `krikbuzz:rl:${key}`;
        await redisClient.zremrangebyscore(redisKey, 0, cutoff);
        const count = await redisClient.zcard(redisKey);

        if (count >= maxRequests) {
          const oldest = await redisClient.zrange(redisKey, 0, 0, 'WITHSCORES');
          const oldestTs = oldest?.[1] ? Number(oldest[1]) : now;
          const retryAfterSeconds = Math.max(1, Math.ceil((oldestTs + windowMs - now) / 1000));
          res.set('Retry-After', String(retryAfterSeconds));
          return res.status(429).json({
            error: `Rate limit exceeded. Maximum ${maxRequests} messages per ${Math.round(
              windowMs / 1000
            )} seconds.`,
            retryAfterSeconds,
          });
        }

        const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
        await redisClient.zadd(redisKey, now, member);
        await redisClient.pexpire(redisKey, windowMs);
        return next();
      } catch {
        // Fall through to local in-memory limiter if Redis temporarily hiccups
      }
    }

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

    // Prevent unbounded growth of in-memory Map under high unique-user traffic
    if (hits.size > 2000) {
      for (const [k, timestamps] of hits.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hits.delete(k);
        }
      }
    }
    return next();
  };
}
