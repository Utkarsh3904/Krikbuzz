import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';

import { createEventBus } from '../../src/realtime/eventBus.js';
import { createWsHub } from '../../src/realtime/wsHub.js';

function openClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const received = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push({ seq: msg.seq, at: performance.now() });
      }
    });
    ws.once('open', () => resolve({ ws, received }));
    ws.once('error', reject);
  });
}

describe('Phase 3 Load Test: 50 concurrent WS clients (<1s fan-out) & reconnect replay', () => {
  let server;
  let wsHub;
  let eventBus;
  let wsBaseUrl;
  const ballStore = [];

  const fakeMatchModel = {
    findById(id) {
      const exists = id === 'demo' ? { _id: 'demo' } : null;
      return { select: () => ({ lean: async () => exists }) };
    },
  };

  const fakeBallModel = {
    find(filter) {
      return {
        sort() {
          return {
            lean: async () =>
              ballStore
                .filter((b) => b.matchId === filter.matchId && b.seq > filter.seq.$gt)
                .sort((a, b) => a.seq - b.seq),
          };
        },
      };
    },
  };

  before(async () => {
    eventBus = createEventBus();
    server = http.createServer((_req, res) => res.end('ok'));
    wsHub = createWsHub({
      server,
      eventBus,
      MatchModel: fakeMatchModel,
      BallModel: fakeBallModel,
      heartbeatMs: 60000,
    });
    await new Promise((resolve) => server.listen(0, resolve));
    wsBaseUrl = `ws://127.0.0.1:${server.address().port}/ws`;
  });

  after(async () => {
    await wsHub.close();
    await eventBus.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it('fans out every ball to 50 live clients within 1000ms and replays missed balls cleanly on reconnect', async () => {
    const CLIENT_COUNT = 50;
    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => openClient(`${wsBaseUrl}?matchId=demo`))
    );
    assert.equal(wsHub.getViewerCount('demo'), CLIENT_COUNT);

    const latencies = [];

    for (let seq = 1; seq <= 5; seq++) {
      const ball = { matchId: 'demo', seq, runsBat: seq % 6, totalRuns: seq % 6 };
      ballStore.push(ball);
      const sentAt = performance.now();
      await eventBus.publish('demo', { type: 'ball', ...ball });

      await new Promise((resolve, reject) => {
        const deadline = Date.now() + 1000;
        const timer = setInterval(() => {
          const allGotIt = clients.every((c) => c.received.some((r) => r.seq === seq));
          if (allGotIt) {
            clearInterval(timer);
            for (const c of clients) {
              const hit = c.received.find((r) => r.seq === seq);
              latencies.push(hit.at - sentAt);
            }
            resolve();
          } else if (Date.now() > deadline) {
            clearInterval(timer);
            reject(new Error(`Ball seq=${seq} did not reach all 50 clients within 1000ms`));
          }
        }, 5);
      });
    }

    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.5)].toFixed(2);
    const p95 = latencies[Math.floor(latencies.length * 0.95)].toFixed(2);
    const max = latencies[latencies.length - 1].toFixed(2);
    console.log(`[ws-load] 50 clients x 5 balls -> p50=${p50}ms p95=${p95}ms max=${max}ms`);
    assert.ok(Number(max) < 1000);

    // Disconnect 10 clients at seq=5, emit seq 6..8 offline, reconnect with since=5, then live seq=9
    const reconnecting = clients.slice(0, 10);
    for (const c of reconnecting) {
      c.ws.close();
    }
    await new Promise((r) => setTimeout(r, 40));

    for (let seq = 6; seq <= 8; seq++) {
      const ball = { matchId: 'demo', seq, runsBat: 1, totalRuns: 1 };
      ballStore.push(ball);
      await eventBus.publish('demo', { type: 'ball', ...ball });
    }

    const reconnected = await Promise.all(
      Array.from({ length: 10 }, () => openClient(`${wsBaseUrl}?matchId=demo&since=5`))
    );

    const liveBall = { matchId: 'demo', seq: 9, runsBat: 4, totalRuns: 4 };
    ballStore.push(liveBall);
    await eventBus.publish('demo', { type: 'ball', ...liveBall });

    await new Promise((resolve, reject) => {
      const deadline = Date.now() + 1000;
      const timer = setInterval(() => {
        const ready = reconnected.every((c) => c.received.length >= 4);
        if (ready) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          reject(new Error('Reconnected clients did not receive all missed + live balls'));
        }
      }, 10);
    });

    for (const c of reconnected) {
      assert.deepEqual(
        c.received.map((r) => r.seq),
        [6, 7, 8, 9]
      );
      c.ws.close();
    }
    for (const c of clients.slice(10)) {
      c.ws.close();
    }
  });
});
