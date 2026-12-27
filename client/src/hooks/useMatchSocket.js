import { useEffect, useRef, useState } from 'react';
import { buildWsUrl } from '../api.js';

/**
 * Connects to /ws?matchId=<id>&since=<lastSeq> once initialSeq is known,
 * and reconnects automatically with backoff so zero balls are missed.
 */
export function useMatchSocket({
  matchId,
  initialSeq,
  enabled,
  onBall,
  onScorecard,
  onCommentary,
  onChat,
  onLeaderboard,
  onInningsSummary,
}) {
  const [status, setStatus] = useState('connecting'); // connecting | live | offline
  const lastSeqRef = useRef(0);
  const callbacksRef = useRef({
    onBall,
    onScorecard,
    onCommentary,
    onChat,
    onLeaderboard,
    onInningsSummary,
  });

  useEffect(() => {
    callbacksRef.current = {
      onBall,
      onScorecard,
      onCommentary,
      onChat,
      onLeaderboard,
      onInningsSummary,
    };
  });

  useEffect(() => {
    if (typeof initialSeq === 'number' && initialSeq > lastSeqRef.current) {
      lastSeqRef.current = initialSeq;
    }
  }, [initialSeq]);

  useEffect(() => {
    if (!enabled || initialSeq === null || initialSeq === undefined) return;

    let ws = null;
    let closed = false;
    let attempt = 0;
    let retryTimer = null;

    function connect() {
      if (closed) return;
      setStatus(navigator.onLine ? 'connecting' : 'offline');
      const url = buildWsUrl(matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        attempt = 0;
        setStatus('live');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const cb = callbacksRef.current;

          if (msg.type === 'ball') {
            if (typeof msg.seq === 'number') {
              if (msg.seq <= lastSeqRef.current) return;
              lastSeqRef.current = msg.seq;
            }
            cb.onBall?.(msg);
          } else if (msg.type === 'scorecard') {
            cb.onScorecard?.(msg.match);
          } else if (msg.type === 'commentary') {
            cb.onCommentary?.(msg);
          } else if (msg.type === 'chat') {
            cb.onChat?.(msg.message);
          } else if (msg.type === 'leaderboard') {
            cb.onLeaderboard?.(msg.leaderboard);
          } else if (msg.type === 'innings_summary') {
            cb.onInningsSummary?.(msg.summary);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closed) return;
        setStatus(navigator.onLine ? 'connecting' : 'offline');
        const delay = Math.min(10000, 800 * Math.pow(1.6, attempt)) + Math.random() * 300;
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    const handleOnline = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        clearTimeout(retryTimer);
        connect();
      }
    };
    const handleOffline = () => setStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      ws?.close();
    };
  }, [matchId, enabled, initialSeq !== null && initialSeq !== undefined]);

  return { status };
}
