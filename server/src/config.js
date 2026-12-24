import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env if present, then server/.env (without overriding existing env vars)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'dev-only-jwt-secret-change-me';

if (nodeEnv === 'production' && jwtSecret === 'dev-only-jwt-secret-change-me') {
  console.warn('[config] WARNING: Using default JWT_SECRET in production. Set JWT_SECRET env var!');
}

const rawInterval = Number(process.env.SIM_INTERVAL_MS || 2500);
// Spec: at least one ball every 3 seconds (hard cap at 3000ms)
const simIntervalMs =
  Number.isFinite(rawInterval) && rawInterval > 0 ? Math.min(rawInterval, 3000) : 2500;

export const config = {
  nodeEnv,
  port: Number(process.env.PORT || 3001),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  admin: {
    email: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'AdminChangeMe123!',
    name: (process.env.ADMIN_NAME || 'Match Admin').trim(),
  },
  demoMaxOvers: Math.max(1, Number(process.env.DEMO_MAX_OVERS || 10)),
  simIntervalMs,
  ballTtlSeconds: Number(process.env.BALL_TTL_SECONDS || 6 * 60 * 60),
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  },
  redisUrl: process.env.REDIS_URL || '',
};
