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
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    if (config.nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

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

  const authLimiter = createSlidingWindowLimiter({
    maxRequests: 30,
    windowMs: 60_000,
    keyFn: (req) => `auth:${req.ip}`,
    redisClient: eventBus?.redisClient || null,
  });

  const askLimiter = createSlidingWindowLimiter({
    maxRequests: 30,
    windowMs: 60_000,
    keyFn: (req) => `ask:${req.user?.id || req.ip}`,
    redisClient: eventBus?.redisClient || null,
  });

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authLimiter, createAuthRouter({ UserModel }));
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
  app.use('/api/matches/:id/ask', askLimiter);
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
