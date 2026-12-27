import { WebSocketServer, WebSocket } from 'ws';
import { Match, Ball } from '../models/index.js';

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/**
 * Attaches a native WebSocket hub at /ws?matchId=<id>&since=<seq>.
 * - Without `since`: streams live events only.
 * - With `since`: replays missed balls (seq > since) while buffering live balls
 *   so zero deliveries are dropped or duplicated during catch-up.
 */
export function createWsHub({
  server,
  eventBus,
  MatchModel = Match,
  BallModel = Ball,
  heartbeatMs = 25000,
} = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const roomViewers = new Map();

  function addViewer(matchId, ws) {
    if (!roomViewers.has(matchId)) {
      roomViewers.set(matchId, new Set());
    }
    roomViewers.get(matchId).add(ws);
  }

  function removeViewer(matchId, ws) {
    const set = roomViewers.get(matchId);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) {
      roomViewers.delete(matchId);
    }
  }

  function getViewerCount(matchId) {
    return roomViewers.get(matchId)?.size || 0;
  }

  const upgradeHandler = (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  };

  server.on('upgrade', upgradeHandler);

  wss.on('connection', async (ws, _req, url) => {
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');
    const hasSince = rawSince !== null && rawSince !== '';

    let since = 0;
    if (hasSince) {
      since = Number(rawSince);
      if (!Number.isInteger(since) || since < 0) {
        ws.close(4000, 'Invalid "since" parameter');
        return;
      }
    }

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let matchExists = null;
    try {
      matchExists = await MatchModel.findById(matchId).select('_id').lean();
    } catch {
      ws.close(1011, 'Database error');
      return;
    }

    if (!matchExists) {
      ws.close(4004, `Match "${matchId}" not found`);
      return;
    }

    if (ws.readyState !== WebSocket.OPEN) return;

    addViewer(matchId, ws);

    let replaying = hasSince;
    let lastSentSeq = hasSince ? since : 0;
    const pendingBuffer = [];

    const unsubscribe = eventBus.subscribe(matchId, (event) => {
      if (ws.readyState !== WebSocket.OPEN) return;

      if (replaying) {
        pendingBuffer.push(event);
        return;
      }

      if (event.type === 'ball') {
        if (event.seq <= lastSentSeq) return;
        lastSentSeq = event.seq;
      }
      sendJson(ws, event);
    });

    ws.on('close', () => {
      unsubscribe();
      removeViewer(matchId, ws);
    });

    ws.on('error', () => {
      unsubscribe();
      removeViewer(matchId, ws);
    });

    if (!hasSince) {
      return;
    }

    try {
      const missedBalls = await BallModel.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean();

      if (ws.readyState !== WebSocket.OPEN) return;

      for (const ball of missedBalls) {
        if (ball.seq > lastSentSeq) {
          sendJson(ws, { type: 'ball', ...ball, seq: ball.seq });
          lastSentSeq = ball.seq;
        }
      }

      // Flush buffered live balls in strict seq order, then other live events
      const bufferedBalls = pendingBuffer
        .filter((e) => e.type === 'ball' && e.seq > lastSentSeq)
        .sort((a, b) => a.seq - b.seq);

      for (const ballEvent of bufferedBalls) {
        if (ballEvent.seq > lastSentSeq) {
          sendJson(ws, ballEvent);
          lastSentSeq = ballEvent.seq;
        }
      }

      for (const event of pendingBuffer) {
        if (event.type !== 'ball') {
          sendJson(ws, event);
        }
      }

      pendingBuffer.length = 0;
      replaying = false;
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Replay failed');
      }
    }
  });

  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.isAlive) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, heartbeatMs);

  async function close() {
    clearInterval(heartbeatTimer);
    server.off('upgrade', upgradeHandler);
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise((resolve) => wss.close(resolve));
  }

  return {
    wss,
    getViewerCount,
    close,
  };
}
