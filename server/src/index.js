import http from 'node:http';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { seedDatabase } from './seed.js';
import { createMatchSimulator } from './simulator/matchSimulator.js';
import { createApp } from './app.js';

async function start() {
  await connectDb(config.mongoUri);
  console.log('[db] Connected to MongoDB');

  await seedDatabase();

  const simulators = new Map();
  const demoSimulator = createMatchSimulator({ matchId: 'demo' });
  simulators.set('demo', demoSimulator);

  const app = createApp({
    getSimulator: (matchId) => {
      if (!simulators.has(matchId)) {
        simulators.set(matchId, createMatchSimulator({ matchId }));
      }
      return simulators.get(matchId);
    },
  });

  const server = http.createServer(app);

  server.listen(config.port, () => {
    console.log(`[server] Krikbuzz Live API listening on http://localhost:${config.port}`);
    demoSimulator.start();
    console.log(`[simulator] Demo match live loop started (${config.simIntervalMs}ms cadence)`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    demoSimulator.stop();
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
