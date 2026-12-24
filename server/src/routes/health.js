import { Router } from 'express';
import { isDbConnected } from '../db.js';
import { config } from '../config.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    db: isDbConnected() ? 'connected' : 'disconnected',
    aiMode: config.gemini.apiKey ? 'gemini' : 'fallback',
  });
});
