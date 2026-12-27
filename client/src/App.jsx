import { useCallback, useEffect, useState } from 'react';
import {
  apiRequest,
  clearStoredAuth,
  getStoredAuth,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  saveStoredAuth,
} from './api.js';
import { useMatchSocket } from './hooks/useMatchSocket.js';
import { useWicketAlerts } from './hooks/useWicketAlerts.js';
import { Scoreboard } from './components/Scoreboard.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { ScorecardTable } from './components/ScorecardTable.jsx';
import { PredictionPanel } from './components/PredictionPanel.jsx';
import { FanChat } from './components/FanChat.jsx';
import { AskTheMatch } from './components/AskTheMatch.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { AdminControls } from './components/AdminControls.jsx';

const MATCH_ID = 'demo';
const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
];

export default function App() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [previousSummaries, setPreviousSummaries] = useState([]);
  const [initialSeq, setInitialSeq] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [offlineSavedAt, setOfflineSavedAt] = useState(null);
  const [activeTab, setActiveTab] = useState('live');
  const [desktopView, setDesktopView] = useState('feed'); // feed | scorecard

  const {
    enabled: wicketAlertsEnabled,
    latestAlert: wicketAlert,
    toggleAlerts: toggleWicketAlerts,
    notifyWicket,
    dismissAlert: dismissWicketAlert,
  } = useWicketAlerts();

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [matchRes, lbRes, chatRes] = await Promise.all([
        apiRequest(`/api/matches/${MATCH_ID}`),
        apiRequest(`/api/matches/${MATCH_ID}/leaderboard`),
        apiRequest(`/api/matches/${MATCH_ID}/chat`),
      ]);

      const m = matchRes.match;
      setMatch(m);
      setBalls([...(m.recentBalls || [])].sort((a, b) => b.seq - a.seq));
      setInitialSeq(m.latestSeq ?? 0);
      setLeaderboard(lbRes.leaderboard || []);
      setChatMessages(chatRes.messages || []);
      setOfflineSavedAt(null);
      saveOfflineSnapshot(MATCH_ID, m);
    } catch (err) {
      const cached = loadOfflineSnapshot(MATCH_ID);
      if (cached?.snapshot) {
        setMatch(cached.snapshot);
        setBalls([...(cached.snapshot.recentBalls || [])].sort((a, b) => b.seq - a.seq));
        setOfflineSavedAt(cached.savedAt || Date.now());
      } else {
        setLoadError(err.message || 'Unable to load match data');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!auth.token) {
      setMyPredictions([]);
      return;
    }
    apiRequest(`/api/matches/${MATCH_ID}/predictions/me`, { token: auth.token })
      .then((data) => setMyPredictions(data.predictions || []))
      .catch(() => {});
  }, [auth.token, match?.openPrediction?.over, match?.cycle]);

  const {
    status: wsStatus,
    reconnectAttempt,
    reconnectNow,
  } = useMatchSocket({
    matchId: MATCH_ID,
    initialSeq,
    enabled: initialSeq !== null && !offlineSavedAt,
    onBall: (ball) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [ball, ...prev].slice(0, 80);
      });
      notifyWicket(ball);
    },
    onScorecard: (snapshot) => {
      setMatch((prev) => {
        // When a new cycle begins, archive previous cycle summaries separately
        if (prev && snapshot.cycle !== prev.cycle) {
          if (prev.summaries?.length > 0) {
            setPreviousSummaries((old) => {
              const merged = [...prev.summaries, ...old];
              return merged.slice(0, 4);
            });
          }
          return { ...snapshot, summaries: [] };
        }
        return {
          ...snapshot,
          summaries: prev?.summaries || snapshot.summaries || [],
        };
      });
      saveOfflineSnapshot(MATCH_ID, snapshot);
    },
    onCommentary: ({ seq, commentary, source }) => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source } : b))
      );
    },
    onChat: (message) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m._id === message._id)) return prev;
        return [...prev, message].slice(-60);
      });
    },
    onLeaderboard: (rows) => {
      setLeaderboard(rows || []);
    },
    onInningsSummary: (summary) => {
      setMatch((prev) => {
        if (!prev) return prev;
        if (summary.cycle !== prev.cycle) {
          setPreviousSummaries((old) => {
            const exists = old.some(
              (s) => s.cycle === summary.cycle && s.innings === summary.innings
            );
            return exists ? old : [summary, ...old].slice(0, 4);
          });
          return prev;
        }
        const existing = prev.summaries || [];
        const filtered = existing.filter(
          (s) => !(s.cycle === summary.cycle && s.innings === summary.innings)
        );
        return { ...prev, summaries: [...filtered, summary] };
      });
    },
  });

  function handleAuthSuccess(token, user) {
    saveStoredAuth(token, user);
    setAuth({ token, user });
  }

  function handleLogout() {
    clearStoredAuth();
    setAuth({ token: null, user: null });
    setMyPredictions([]);
  }

  const isOffline = Boolean(offlineSavedAt) || wsStatus === 'offline';
  const connectionBadge = isOffline
    ? { text: 'OFFLINE', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40', pulse: false }
    : wsStatus === 'live'
      ? {
          text: 'LIVE',
          cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
          pulse: true,
        }
      : wsStatus === 'reconnecting'
        ? {
            text: `RECONNECTING${reconnectAttempt > 1 ? ` (${reconnectAttempt})` : ''}`,
            cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
            pulse: true,
          }
        : {
            text: 'SYNCING',
            cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
            pulse: false,
          };

  const currentCycleBalls = match ? balls.filter((b) => b.cycle === match.cycle) : balls;
  const previousCycleBalls = match ? balls.filter((b) => b.cycle !== match.cycle) : [];
  const hasOpenPrediction = Boolean(match?.openPrediction && !match.openPrediction.locked);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 lg:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-sm font-black text-emerald-400">
              KB
            </span>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                Krikbuzz Live
              </h1>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                {match?.title || 'Live Cricket Match Centre'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              title={wicketAlertsEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                wicketAlertsEnabled
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {wicketAlertsEnabled ? 'Wicket Alerts: ON' : 'Wicket Alerts'}
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${connectionBadge.cls}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full bg-current ${
                  connectionBadge.pulse ? 'animate-pulse' : ''
                }`}
              />
              {connectionBadge.text}
            </span>

            {auth.user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs text-slate-300">
                  {auth.user.name}
                  {auth.user.role === 'admin' ? (
                    <span className="ml-1 text-amber-300 font-semibold">(Admin)</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 sm:px-4 pt-3 sm:pt-4 space-y-3.5 sm:space-y-4">
        {isOffline ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
          >
            <span>
              Offline mode: showing cached scorecard
              {offlineSavedAt
                ? ` (saved ${new Date(offlineSavedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })})`
                : ''}
              .
            </span>
            <button
              type="button"
              onClick={loadInitialData}
              className="rounded bg-amber-500/20 px-2.5 py-1 font-semibold hover:bg-amber-500/30"
            >
              Retry
            </button>
          </div>
        ) : wsStatus === 'reconnecting' ? (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
          >
            <span>Connection interrupted. Reconnecting and catching up missed balls…</span>
            <button
              type="button"
              onClick={reconnectNow}
              className="rounded bg-amber-500/20 px-2.5 py-1 font-semibold hover:bg-amber-500/30"
            >
              Reconnect now
            </button>
          </div>
        ) : null}

        {wicketAlert ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100 shadow-lg"
          >
            <div>
              <strong className="text-rose-300">{wicketAlert.title}</strong>
              <span className="ml-2 text-rose-200/90">{wicketAlert.body}</span>
            </div>
            <button
              type="button"
              onClick={dismissWicketAlert}
              aria-label="Dismiss wicket alert"
              className="rounded px-2 py-0.5 text-rose-200 hover:bg-rose-500/20"
            >
              ✕
            </button>
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={loadInitialData}
              className="rounded bg-rose-500/20 px-2.5 py-1 font-semibold hover:bg-rose-500/30"
            >
              Retry
            </button>
          </div>
        ) : null}

        <Scoreboard match={match} recentBalls={currentCycleBalls} />

        {auth.user?.role === 'admin' ? (
          <AdminControls matchId={MATCH_ID} paused={match?.paused} token={auth.token} />
        ) : null}

        {/* Mobile tab content */}
        <div className="lg:hidden space-y-4">
          {activeTab === 'live' ? (
            <BallFeed
              balls={currentCycleBalls}
              previousBalls={previousCycleBalls}
              currentCycle={match?.cycle}
              loading={loading}
            />
          ) : null}
          {activeTab === 'scorecard' ? (
            <ScorecardTable match={match} previousSummaries={previousSummaries} loading={loading} />
          ) : null}
          {activeTab === 'predict' ? (
            <PredictionPanel
              matchId={MATCH_ID}
              openPrediction={match?.openPrediction}
              legalBallsInOver={
                match?.innings?.[match?.currentInnings]?.legalBallsInCurrentOver ?? 0
              }
              user={auth.user}
              token={auth.token}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              loading={loading}
              onPredicted={(pred) => setMyPredictions((prev) => [pred, ...prev])}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          ) : null}
          {activeTab === 'chat' ? (
            <FanChat
              matchId={MATCH_ID}
              messages={chatMessages}
              user={auth.user}
              token={auth.token}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          ) : null}
          {activeTab === 'ask' ? (
            <AskTheMatch
              matchId={MATCH_ID}
              user={auth.user}
              token={auth.token}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          ) : null}
        </div>

        {/* Desktop broadcast grid */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4 lg:items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
              <button
                type="button"
                onClick={() => setDesktopView('feed')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  desktopView === 'feed'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ball-by-Ball Commentary
              </button>
              <button
                type="button"
                onClick={() => setDesktopView('scorecard')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  desktopView === 'scorecard'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Full Scorecard & Summaries
              </button>
            </div>

            {desktopView === 'feed' ? (
              <BallFeed
                balls={currentCycleBalls}
                previousBalls={previousCycleBalls}
                currentCycle={match?.cycle}
                loading={loading}
              />
            ) : (
              <ScorecardTable
                match={match}
                previousSummaries={previousSummaries}
                loading={loading}
              />
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <PredictionPanel
              matchId={MATCH_ID}
              openPrediction={match?.openPrediction}
              legalBallsInOver={
                match?.innings?.[match?.currentInnings]?.legalBallsInCurrentOver ?? 0
              }
              user={auth.user}
              token={auth.token}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              loading={loading}
              onPredicted={(pred) => setMyPredictions((prev) => [pred, ...prev])}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
            <AskTheMatch
              matchId={MATCH_ID}
              user={auth.user}
              token={auth.token}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
            <FanChat
              matchId={MATCH_ID}
              messages={chatMessages}
              user={auth.user}
              token={auth.token}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          </div>
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Match sections"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-5">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-3 text-xs font-semibold transition focus:outline-none focus:bg-slate-900 ${
                  active ? 'text-emerald-400 border-t-2 border-emerald-400' : 'text-slate-400'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'predict' && hasOpenPrediction ? (
                  <span
                    aria-label="Prediction open"
                    className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
