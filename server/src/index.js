import http from 'node:http';
import crypto from 'node:crypto';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { seedDatabase } from './seed.js';
import { createMatchSimulator } from './simulator/matchSimulator.js';
import { tryAcquireOrRenewLease, releaseLease } from './simulator/leaderLease.js';
import { scoreCompletedOver, getMatchLeaderboard } from './cricket/predictions.js';
import { createCommentaryBatcher } from './ai/commentaryBatcher.js';
import { generateInningsSummary } from './ai/inningsSummary.js';
import { createEventBus } from './realtime/eventBus.js';
import { createWsHub } from './realtime/wsHub.js';
import { createApp } from './app.js';

async function start() {
  await connectDb(config.mongoUri);
  console.log('[db] Connected to MongoDB');

  await seedDatabase();

  const instanceId = crypto.randomUUID();
  const eventBus = createEventBus({ redisUrl: config.redisUrl });
  console.log(`[realtime] EventBus mode: ${eventBus.mode}`);
  const simulators = new Map();
  let wsHub = null;

  const commentaryBatcher = createCommentaryBatcher({
    eventBus,
    getViewerCount: (id) => (wsHub ? wsHub.getViewerCount(id) : 0),
  });

  const getSimulator = (matchId) => {
    if (!simulators.has(matchId)) {
      simulators.set(
        matchId,
        createMatchSimulator({
          matchId,
          acquireLeadership: () =>
            tryAcquireOrRenewLease({
              matchId,
              ownerId: instanceId,
              ttlMs: 10_000,
            }),
          onBall: async (ball, snapshot) => {
            await eventBus.publish(ball.matchId, { type: 'ball', ...ball });
            await eventBus.publish(ball.matchId, { type: 'scorecard', match: snapshot });
            // Fire-and-forget: never blocks live ball delivery
            commentaryBatcher.enqueueBall(ball);
          },
          onOverComplete: async ({ matchId: id, cycle, innings, over, actualRuns }) => {
            const scored = await scoreCompletedOver({
              matchId: id,
              cycle,
              innings,
              over,
              actualRuns,
            });
            if (!scored.alreadyScored) {
              const leaderboard = await getMatchLeaderboard({ matchId: id, cycle });
              await eventBus.publish(id, {
                type: 'over_scored',
                cycle,
                innings,
                over,
                actualRuns,
                actualBucket: scored.actualBucket,
              });
              await eventBus.publish(id, { type: 'leaderboard', cycle, leaderboard });
            }
          },
          onInningsComplete: async ({ matchId: id, cycle, innings, battingTeam, balls }) => {
            const summary = await generateInningsSummary({
              matchId: id,
              cycle,
              innings,
              battingTeam,
              balls,
            });
            await eventBus.publish(id, { type: 'innings_summary', summary });
          },
          onCycleReset: async (freshMatch) => {
            await eventBus.publish(freshMatch._id, {
              type: 'match_cycle',
              cycle: freshMatch.cycle,
              leaderboard: [],
            });
          },
        })
      );
    }
    return simulators.get(matchId);
  };

  const demoSimulator = getSimulator('demo');
  const app = createApp({ eventBus, getSimulator });
  const server = http.createServer(app);
  wsHub = createWsHub({ server, eventBus });

  server.listen(config.port, () => {
    console.log(`[server] Krikbuzz Live API + WS listening on http://localhost:${config.port}`);
    demoSimulator.start();
    console.log(`[simulator] Demo match live loop started (${config.simIntervalMs}ms cadence)`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    demoSimulator.stop();
    await releaseLease({ matchId: 'demo', ownerId: instanceId }).catch(() => {});
    commentaryBatcher.stop();
    await wsHub.close();
    await eventBus.close();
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
