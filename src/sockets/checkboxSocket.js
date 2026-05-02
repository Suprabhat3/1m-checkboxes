import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { config } from '../config/env.js';
import { sessionParser } from '../config/session.js';
import { checkSocketRateLimit } from '../middleware/rateLimit.js';
import { CHECKBOX_EVENTS_CHANNEL, setCheckbox } from '../services/checkboxStore.js';
import { subscriber } from '../services/redis.js';

const sockets = new Map();

function sendJson(socket, payload) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcast(payload) {
  for (const socket of sockets.values()) {
    sendJson(socket, payload);
  }
}

function parseJsonMessage(raw) {
  try {
    return JSON.parse(raw.toString());
  } catch {
    return null;
  }
}

export function attachCheckboxWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url, config.appBaseUrl);
    if (pathname !== '/ws') return;

    sessionParser(req, {}, () => {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });
  });

  wss.on('connection', (socket, req) => {
    const socketId = crypto.randomUUID();
    const user = req.session?.user || null;
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';

    socket.id = socketId;
    socket.user = user;
    socket.ip = ip;
    sockets.set(socketId, socket);

    sendJson(socket, {
      type: 'socket:ready',
      socketId,
      user,
      canWrite: Boolean(user),
      connectedUsers: sockets.size,
    });

    broadcast({ type: 'presence:count', connectedUsers: sockets.size });

    socket.on('message', async (raw) => {
      const message = parseJsonMessage(raw);
      if (!message?.type) {
        return sendJson(socket, { type: 'error', error: 'Invalid JSON message.' });
      }

      if (message.type !== 'checkbox:toggle') {
        return sendJson(socket, { type: 'error', error: `Unknown message type: ${message.type}` });
      }

      if (!socket.user) {
        return sendJson(socket, { type: 'error', error: 'Login required to change checkboxes.' });
      }

      try {
        const limit = await checkSocketRateLimit({
          userId: socket.user.id,
          socketId,
          ip,
          windowSeconds: config.rateLimits.socket.windowSeconds,
          max: config.rateLimits.socket.max,
        });

        if (!limit.allowed) {
          return sendJson(socket, {
            type: 'rate-limit',
            error: 'Too many checkbox changes. Please slow down.',
          });
        }

        await setCheckbox({ id: message.id, checked: message.checked, user: socket.user });
      } catch (error) {
        sendJson(socket, { type: 'error', error: error.message || 'Toggle failed.' });
      }
    });

    socket.on('close', () => {
      sockets.delete(socketId);
      broadcast({ type: 'presence:count', connectedUsers: sockets.size });
    });
  });

  subscriber.subscribe(CHECKBOX_EVENTS_CHANNEL);
  subscriber.on('message', (channel, raw) => {
    if (channel !== CHECKBOX_EVENTS_CHANNEL) return;

    const event = parseJsonMessage(raw);
    if (event) broadcast(event);
  });
}
