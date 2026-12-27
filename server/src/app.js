import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';
import { createSimulateRouter } from './routes/simulate.js';
import { createSlidingWindowLimiter } from './middleware/rateLimiter.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp({
  UserModel,
  MatchModel,
  BallModel,
  PredictionModel,
  ChatMessageModel,
  InningsSummaryModel,
  eventBus,
  moderateFn,
  answerFn,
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

  const chatLimiter = createSlidingWindowLimiter({
    maxRequests: 5,
    windowMs: 10_000,
    redisClient: eventBus?.redisClient || null,
  });

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter({ UserModel }));
  app.use('/api/matches', createMatchesRouter({ MatchModel, BallModel, InningsSummaryModel }));
  app.use('/api/matches', createPredictionsRouter({ MatchModel, PredictionModel }));
  app.use(
    '/api/matches',
    createChatRouter({
      MatchModel,
      ChatMessageModel,
      eventBus,
      moderateFn,
      rateLimiter: chatLimiter,
    })
  );
  app.use(
    '/api/matches',
    createAskRouter({ MatchModel, BallModel, InningsSummaryModel, answerFn })
  );
  app.use('/api/matches', createChatRouter({ MatchModel, ChatMessageModel, eventBus, moderateFn }));
  app.use(
    '/api/matches',
    createAskRouter({ MatchModel, BallModel, InningsSummaryModel, answerFn })
  );
  app.use('/api/matches', createSimulateRouter({ getSimulator }));

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, '../../client/dist');
  const clientIndex = path.join(clientDist, 'index.html');

  if (fs.existsSync(clientIndex)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/|\/ws).*/, (_req, res) => {
      res.sendFile(clientIndex);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
