import { useCallback, useRef, useState } from 'react';

const PREF_KEY = 'krikbuzz:wicketAlerts';

/**
 * Manages opt-in wicket notifications using the browser Notification API
 * plus an in-app wicket alert banner fallback.
 */
export function useWicketAlerts() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [permission, setPermission] = useState(() =>
    supported ? Notification.permission : 'denied'
  );
  const [latestAlert, setLatestAlert] = useState(null);
  const lastSeqRef = useRef(0);

  const toggleAlerts = useCallback(async () => {
    if (!enabled) {
      if (supported && Notification.permission === 'default') {
        const result = await Notification.requestPermission();
        setPermission(result);
      }
      setEnabled(true);
      try {
        localStorage.setItem(PREF_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
    } else {
      setEnabled(false);
      try {
        localStorage.setItem(PREF_KEY, 'false');
      } catch {
        // Ignore storage errors
      }
    }
  }, [enabled, supported]);

  const notifyWicket = useCallback(
    (ball) => {
      if (!ball?.isWicket || ball.seq <= lastSeqRef.current) return;
      lastSeqRef.current = ball.seq;

      const title = `WICKET! ${ball.dismissedBatter || ball.batter} out`;
      const body = `${ball.wicketType || 'Out'} b ${ball.bowler} (${ball.displayOver} ov) · Score ${
        ball.scoreSnapshot?.runs ?? 0
      }/${ball.scoreSnapshot?.wickets ?? 0}`;

      setLatestAlert({ seq: ball.seq, title, body });

      if (enabled && supported && Notification.permission === 'granted') {
        try {
          new Notification(title, {
            body,
            icon: '/icon.svg',
            tag: `wicket-${ball.seq}`,
          });
        } catch {
          // Ignore browser notification errors in restricted contexts
        }
      }
    },
    [enabled, supported]
  );

  const dismissAlert = useCallback(() => {
    setLatestAlert(null);
  }, []);

  return {
    supported,
    enabled,
    permission,
    latestAlert,
    toggleAlerts,
    notifyWicket,
    dismissAlert,
  };
}
