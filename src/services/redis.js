import Redis from 'ioredis';
import { config } from '../config/env.js';

export const redis = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

export const publisher = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

export const subscriber = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

export async function connectRedis() {
  await Promise.all([redis.connect(), publisher.connect(), subscriber.connect()]);
}
