import dotenv from 'dotenv';

dotenv.config();

const numberFromEnv = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const config = {
  port: numberFromEnv('PORT', 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
  sessionSecret: process.env.SESSION_SECRET || 'dev-secret-change-me',
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    callbackUrl:
      process.env.GOOGLE_CALLBACK_URL ||
      `${process.env.APP_BASE_URL || 'http://localhost:3000'}/auth/google/callback`,
  },
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgres://checkbox_user:checkbox_password@localhost:5432/checkboxes',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  checkboxes: {
    total: numberFromEnv('CHECKBOX_TOTAL', 1_000_000),
    chunkSize: numberFromEnv('CHECKBOX_CHUNK_SIZE', 1000),
  },
  rateLimits: {
    http: {
      windowSeconds: numberFromEnv('HTTP_RATE_LIMIT_WINDOW_SECONDS', 60),
      max: numberFromEnv('HTTP_RATE_LIMIT_MAX', 120),
    },
    socket: {
      windowSeconds: numberFromEnv('SOCKET_RATE_LIMIT_WINDOW_SECONDS', 10),
      max: numberFromEnv('SOCKET_RATE_LIMIT_MAX', 35),
    },
  },
};
