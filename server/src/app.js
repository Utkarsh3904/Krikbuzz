import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp({ UserModel } = {}) {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', UserModel ? createAuthRouter({ UserModel }) : createAuthRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
