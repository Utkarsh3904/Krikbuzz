import { useCallback, useEffect, useRef, useState } from 'react';
import { buildWsUrl } from '../api.js';

/**
 * Connects to /ws?matchId=<id>&since=<lastSeq> once initialSeq is known,
 * and reconnects automatically with exponential backoff so zero balls are missed.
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
  onMatchCycle,
}) {
  const [status, setStatus] = useState('connecting'); // connecting | live | reconnecting | offline
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const lastSeqRef = useRef(0);
  const wsRef = useRef(null);
  const retryTimerRef = useRef(null);
  const reconnectFnRef = useRef(null);
  const callbacksRef = useRef({
    onBall,
    onScorecard,
    onCommentary,
    onChat,
    onLeaderboard,
    onInningsSummary,
    onMatchCycle,
  });

  useEffect(() => {
    callbacksRef.current = {
      onBall,
      onScorecard,
      onCommentary,
      onChat,
      onLeaderboard,
      onInningsSummary,
      onMatchCycle,
    };
  });

  useEffect(() => {
    if (typeof initialSeq === 'number' && initialSeq > lastSeqRef.current) {
      lastSeqRef.current = initialSeq;
    }
  }, [initialSeq]);

  useEffect(() => {
    if (!enabled || initialSeq === null || initialSeq === undefined) return;

    let closed = false;
    let attempt = 0;

    function connect() {
      if (closed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      setStatus(attempt > 0 ? 'reconnecting' : 'connecting');
      const url = buildWsUrl(matchId, lastSeqRef.current);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setReconnectAttempt(0);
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
          } else if (msg.type === 'match_cycle') {
            cb.onMatchCycle?.(msg);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closed) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        attempt += 1;
        setReconnectAttempt(attempt);
        setStatus('reconnecting');
        const delay = Math.min(10000, 800 * Math.pow(1.6, attempt - 1)) + Math.random() * 300;
        retryTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    reconnectFnRef.current = () => {
      clearTimeout(retryTimerRef.current);
      attempt = 0;
      setReconnectAttempt(0);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      } else {
        connect();
      }
    };

    const handleOnline = () => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        clearTimeout(retryTimerRef.current);
        connect();
      }
    };
    const handleOffline = () => setStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closed = true;
      clearTimeout(retryTimerRef.current);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      wsRef.current?.close();
    };
  }, [matchId, enabled, initialSeq !== null && initialSeq !== undefined]);

  const reconnectNow = useCallback(() => {
    reconnectFnRef.current?.();
  }, []);

  return { status, reconnectAttempt, reconnectNow };
}
