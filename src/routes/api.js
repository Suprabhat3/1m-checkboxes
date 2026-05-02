import express from 'express';
import { config } from '../config/env.js';
import { currentUser } from '../middleware/auth.js';
import { getCheckboxChunk } from '../services/checkboxStore.js';

export const apiRouter = express.Router();

apiRouter.get('/me', currentUser);

apiRouter.get('/config', (req, res) => {
  res.json({
    checkboxTotal: config.checkboxes.total,
    chunkSize: config.checkboxes.chunkSize,
    anonymousMode: 'read-only',
  });
});

apiRouter.get('/checkboxes', async (req, res, next) => {
  try {
    const chunk = await getCheckboxChunk({
      offset: req.query.offset,
      limit: req.query.limit,
    });

    res.json(chunk);
  } catch (error) {
    next(error);
  }
});
