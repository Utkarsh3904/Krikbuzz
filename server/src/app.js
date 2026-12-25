import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createSimulateRouter } from './routes/simulate.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp({
  UserModel,
  MatchModel,
  BallModel,
  PredictionModel,
  getSimulator,
} = {}) {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter({ UserModel }));
  app.use('/api/matches', createMatchesRouter({ MatchModel, BallModel }));
  app.use('/api/matches', createPredictionsRouter({ MatchModel, PredictionModel }));
  app.use('/api/matches', createSimulateRouter({ getSimulator }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
