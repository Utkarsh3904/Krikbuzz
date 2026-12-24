import http from 'node:http';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { seedDatabase } from './seed.js';
import { createApp } from './app.js';

async function start() {
  await connectDb(config.mongoUri);
  console.log('[db] Connected to MongoDB');

  await seedDatabase();

  const app = createApp();
  const server = http.createServer(app);

  server.listen(config.port, () => {
    console.log(`[server] Krikbuzz Live API listening on http://localhost:${config.port}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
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
