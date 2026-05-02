import session from 'express-session';
import { config } from './env.js';
import { prisma } from './prisma.js';

class PrismaSessionStore extends session.Store {
  get(sid, callback) {
    prisma.session
      .findUnique({ where: { sid } })
      .then((record) => {
        if (!record || record.expiresAt <= new Date()) {
          callback(null, null);
          return;
        }

        callback(null, record.data);
      })
      .catch((error) => callback(error));
  }

  set(sid, sess, callback) {
    const expiresAt = sess.cookie?.expires ? new Date(sess.cookie.expires) : new Date(Date.now() + 86400000);
    const data = JSON.parse(JSON.stringify(sess));

    prisma.session
      .upsert({
        where: { sid },
        update: { data, expiresAt },
        create: { sid, data, expiresAt },
      })
      .then(() => callback(null))
      .catch((error) => callback(error));
  }

  destroy(sid, callback) {
    prisma.session
      .delete({ where: { sid } })
      .catch((error) => {
        if (error.code !== 'P2025') throw error;
      })
      .then(() => callback(null))
      .catch((error) => callback(error));
  }
}

export const sessionParser = session({
  store: new PrismaSessionStore(),
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
});
