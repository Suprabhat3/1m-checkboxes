import crypto from 'node:crypto';
import express from 'express';
import { config } from '../config/env.js';
import { upsertGoogleUser } from '../config/prisma.js';

export const authRouter = express.Router();

const googleAuthUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
const googleTokenUrl = 'https://oauth2.googleapis.com/token';
const googleUserInfoUrl = 'https://openidconnect.googleapis.com/v1/userinfo';

function ensureGoogleConfig() {
  if (!config.google.clientId || !config.google.clientSecret) {
    const error = new Error('Google OAuth credentials are not configured. Check .env.');
    error.status = 500;
    throw error;
  }
}

authRouter.get('/google', (req, res, next) => {
  try {
    ensureGoogleConfig();

    const state = crypto.randomBytes(24).toString('hex');
    req.session.oauthState = state;

    const params = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: config.google.callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });

    res.redirect(`${googleAuthUrl}?${params.toString()}`);
  } catch (error) {
    next(error);
  }
});

authRouter.get('/google/callback', async (req, res, next) => {
  try {
    ensureGoogleConfig();

    const { code, state } = req.query;
    if (!code || !state || state !== req.session.oauthState) {
      return res.status(400).send('Invalid OAuth callback state. Please try logging in again.');
    }

    delete req.session.oauthState;

    const tokenResponse = await fetch(googleTokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: config.google.callbackUrl,
      }),
    });

    if (!tokenResponse.ok) {
      const body = await tokenResponse.text();
      throw new Error(`Google token exchange failed: ${body}`);
    }

    const tokens = await tokenResponse.json();
    const userInfoResponse = await fetch(googleUserInfoUrl, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!userInfoResponse.ok) {
      const body = await userInfoResponse.text();
      throw new Error(`Google userinfo request failed: ${body}`);
    }

    const profile = await userInfoResponse.json();
    const user = await upsertGoogleUser(profile);

    req.session.user = {
      id: user.id,
      googleSub: user.googleSub,
      email: user.email,
      name: user.name,
      picture: user.picture,
    };

    req.session.save(() => res.redirect('/'));
  } catch (error) {
    next(error);
  }
});

authRouter.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('connect.sid');
    return res.json({ ok: true });
  });
});
