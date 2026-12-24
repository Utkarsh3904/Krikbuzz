import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';

import { createEventBus } from '../../src/realtime/eventBus.js';
import { createWsHub } from '../../src/realtime/wsHub.js';

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()));
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitForCount(messages, count, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (messages.length >= count) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${count} messages (got ${messages.length})`));
      }
    }, 10);
  });
}

describe('Phase 3: WebSocket Hub (/ws)', () => {
  let server;
  let wsHub;
  let eventBus;
  let wsBaseUrl;
  let storedBalls;
  let artificialReplayDelayMs = 0;

  const fakeMatchModel = {
    findById(id) {
      const exists = id === 'demo' ? { _id: 'demo' } : null;
      return {
        select: () => ({ lean: async () => exists }),
      };
    },
  };

  const fakeBallModel = {
    find(filter) {
      return {
        sort() {
          return {
            async lean() {
              if (artificialReplayDelayMs > 0) {
                await new Promise((r) => setTimeout(r, artificialReplayDelayMs));
              }
              return storedBalls
                .filter((b) => b.matchId === filter.matchId && b.seq > filter.seq.$gt)
                .sort((a, b) => a.seq - b.seq);
            },
          };
        },
      };
    },
  };

  before(async () => {
    storedBalls = [
      { matchId: 'demo', seq: 1, runsBat: 1, totalRuns: 1 },
      { matchId: 'demo', seq: 2, runsBat: 4, totalRuns: 4 },
      { matchId: 'demo', seq: 3, runsBat: 6, totalRuns: 6 },
    ];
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

  it('sends ONLY live balls when no since parameter is provided', async () => {
    const { ws, messages } = await connectWs(`${wsBaseUrl}?matchId=demo`);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(messages.length, 0);
    assert.equal(wsHub.getViewerCount('demo'), 1);

    await eventBus.publish('demo', { type: 'ball', seq: 4, totalRuns: 2 });
    await waitForCount(messages, 1);
    assert.equal(messages[0].type, 'ball');
    assert.equal(messages[0].seq, 4);

    ws.close();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(wsHub.getViewerCount('demo'), 0);
  });

  it('replays missed balls and buffers live balls arriving mid-replay without gaps or duplicates', async () => {
    artificialReplayDelayMs = 60;
    const { ws, messages } = await connectWs(`${wsBaseUrl}?matchId=demo&since=1`);

    // Publish seq 3 (duplicate of DB) and seq 4 (new live ball) while DB replay is in flight
    await new Promise((r) => setTimeout(r, 20));
    await eventBus.publish('demo', { type: 'ball', seq: 3, totalRuns: 6 });
    await eventBus.publish('demo', { type: 'ball', seq: 4, totalRuns: 1 });

    await waitForCount(messages, 3);
    assert.deepEqual(
      messages.map((m) => m.seq),
      [2, 3, 4]
    );

    artificialReplayDelayMs = 0;
    ws.close();
  });

  it('closes with 4000 for invalid since and 4004 for unknown matchId', async () => {
    const badSinceCode = await new Promise((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?matchId=demo&since=-2`);
      ws.once('close', (code) => resolve(code));
    });
    assert.equal(badSinceCode, 4000);

    const missingMatchCode = await new Promise((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?matchId=unknown`);
      ws.once('close', (code) => resolve(code));
    });
    assert.equal(missingMatchCode, 4004);
  });
});
