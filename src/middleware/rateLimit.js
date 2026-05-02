import { redis } from '../services/redis.js';

export function makeRedisRateLimiter({ prefix, windowSeconds, max, identity }) {
  return async function rateLimit(req, res, next) {
    try {
      const id = identity(req);
      const key = `rate:${prefix}:${id}`;
      const count = await redis.incr(key);

      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }

      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(max - count, 0)));

      if (count > max) {
        return res.status(429).json({ error: 'Too many requests. Please slow down.' });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export async function checkSocketRateLimit({ userId, socketId, ip, windowSeconds, max }) {
  const identity = userId ? `user:${userId}` : `socket:${socketId}:ip:${ip}`;
  const key = `rate:socket-toggle:${identity}`;
  const count = await redis.incr(key);

  if (count === 1) {
    await redis.expire(key, windowSeconds);
  }

  return {
    allowed: count <= max,
    remaining: Math.max(max - count, 0),
  };
}
