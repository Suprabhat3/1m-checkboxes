import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config/env.js';
import { sessionParser } from './config/session.js';
import { makeRedisRateLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/api.js';
import { authRouter } from './routes/auth.js';
import { connectRedis } from './services/redis.js';
import { attachCheckboxWebSocket } from './sockets/checkboxSocket.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(sessionParser);

app.use(
  '/api',
  makeRedisRateLimiter({
    prefix: 'http-api',
    windowSeconds: config.rateLimits.http.windowSeconds,
    max: config.rateLimits.http.max,
    identity: (req) => req.session?.user?.id || req.ip,
  }),
  apiRouter,
);
app.use('/auth', authRouter);
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((error, req, res, next) => {
  const status = error.status || 500;
  console.error(error);
  res.status(status).json({ error: error.message || 'Internal server error' });
});

async function start() {
  await connectRedis();
  attachCheckboxWebSocket(server);

  server.listen(config.port, () => {
    console.log(`1M Checkboxes running at ${config.appBaseUrl}`);
  });
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
