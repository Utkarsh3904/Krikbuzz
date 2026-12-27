import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bell,
  BellOff,
  ClipboardList,
  LogOut,
  MessageSquare,
  SlidersHorizontal,
  Sparkles,
  Target,
  User,
  X,
} from 'lucide-react';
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
import { CompactScoreBar, Scoreboard } from './components/Scoreboard.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { ScorecardTable } from './components/ScorecardTable.jsx';
import { PredictionPanel } from './components/PredictionPanel.jsx';
import { FanChat } from './components/FanChat.jsx';
import { AskTheMatch } from './components/AskTheMatch.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { AdminDrawer } from './components/AdminControls.jsx';

const MATCH_ID = 'demo';
const TABS = [
  { id: 'live', label: 'Live', icon: Activity },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

export default function App() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef(null);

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
  const [mainView, setMainView] = useState('feed'); // feed | scorecard (tablet & desktop)
  const [sideTab, setSideTab] = useState('predict'); // predict | chat | ask (tablet 2-col)

  const {
    enabled: wicketAlertsEnabled,
    latestAlert: wicketAlert,
    toggleAlerts: toggleWicketAlerts,
    notifyWicket,
    dismissAlert: dismissWicketAlert,
  } = useWicketAlerts();

  // Auto-dismiss wicket toast after 4.5s without layout shift
  useEffect(() => {
    if (!wicketAlert) return undefined;
    const timer = setTimeout(dismissWicketAlert, 4500);
    return () => clearTimeout(timer);
  }, [wicketAlert, dismissWicketAlert]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const onClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [profileMenuOpen]);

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
      const sinceSeq = Math.max(0, (m.latestSeq ?? 0) - 160);
      const ballsRes = await apiRequest(`/api/matches/${MATCH_ID}/balls?since=${sinceSeq}`).catch(
        () => ({ balls: m.recentBalls || [] })
      );
      const hydratedBalls = (ballsRes.balls?.length ? ballsRes.balls : m.recentBalls || []).sort(
        (a, b) => b.seq - a.seq
      );

      setMatch(m);
      setBalls(hydratedBalls.slice(0, 200));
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
        return [ball, ...prev].slice(0, 200);
      });
      notifyWicket(ball);
    },
    onScorecard: (snapshot) => {
      setMatch((prev) => {
        if (prev && snapshot.cycle !== prev.cycle) {
          if (prev.summaries?.length > 0) {
            setPreviousSummaries((old) => [...prev.summaries, ...old].slice(0, 4));
          }
          setChatMessages([]);
          setLeaderboard([]);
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
      if (auth.token) {
        apiRequest(`/api/matches/${MATCH_ID}/predictions/me`, { token: auth.token })
          .then((data) => setMyPredictions(data.predictions || []))
          .catch(() => {});
      }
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
    onMatchCycle: ({ leaderboard: freshBoard }) => {
      setChatMessages([]);
      setLeaderboard(freshBoard || []);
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
    setProfileMenuOpen(false);
    setAdminDrawerOpen(false);
  }

  const isOffline = Boolean(offlineSavedAt) || wsStatus === 'offline';
  const badge = isOffline
    ? { text: 'OFFLINE', dot: 'bg-[#D92D20]', cls: 'text-[#D92D20] border-[#D92D20]/30' }
    : wsStatus === 'live'
      ? { text: 'LIVE', dot: 'bg-[#0B6E4F]', cls: 'text-[#0B6E4F] border-[#0B6E4F]/30' }
      : wsStatus === 'reconnecting'
        ? {
            text: `RECONNECTING${reconnectAttempt > 1 ? ` (${reconnectAttempt})` : ''}`,
            dot: 'bg-[#C4600A]',
            cls: 'text-[#C4600A] border-[#C4600A]/30',
          }
        : { text: 'SYNCING', dot: 'bg-[#6B7280]', cls: 'text-[#6B7280] border-[#E5E7EB]' };

  const currentCycleBalls = match ? balls.filter((b) => b.cycle === match.cycle) : balls;
  const previousCycleBalls = match ? balls.filter((b) => b.cycle !== match.cycle) : [];
  const hasOpenPrediction = Boolean(match?.openPrediction && !match.openPrediction.locked);

  return (
    <div className="min-h-screen bg-[#F5F6F7] text-[#1A1D21] pb-24 md:pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E5E7EB] bg-white">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo.png"
                alt="Krikbuzz Live logo"
                className="h-8 w-8 shrink-0 rounded-lg object-contain"
              />
              <h1 className="text-base font-bold tracking-tight text-[#1A1D21] truncate">
                Krikbuzz Live
              </h1>
            </div>

            {/* Desktop top navigation */}
            <nav aria-label="Primary view" className="hidden lg:flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMainView('feed')}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  mainView === 'feed'
                    ? 'bg-[#0B6E4F] text-white'
                    : 'text-[#6B7280] hover:text-[#1A1D21]'
                }`}
              >
                Live Commentary
              </button>
              <button
                type="button"
                onClick={() => setMainView('scorecard')}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  mainView === 'scorecard'
                    ? 'bg-[#0B6E4F] text-white'
                    : 'text-[#6B7280] hover:text-[#1A1D21]'
                }`}
              >
                Scorecard
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
              {badge.text}
            </span>

            <button
              type="button"
              onClick={toggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              aria-label={wicketAlertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              title={wicketAlertsEnabled ? 'Wicket alerts on' : 'Wicket alerts off'}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border transition ${
                wicketAlertsEnabled
                  ? 'border-[#D92D20] bg-[#D92D20]/10 text-[#D92D20]'
                  : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#1A1D21]'
              }`}
            >
              {wicketAlertsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {auth.user ? (
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  aria-expanded={profileMenuOpen}
                  aria-label="Account menu"
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#1A1D21] hover:border-[#0B6E4F]"
                >
                  <User className="h-4 w-4 text-[#0B6E4F]" />
                  <span className="hidden sm:inline max-w-[110px] truncate">{auth.user.name}</span>
                </button>

                {profileMenuOpen ? (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-[#E5E7EB] bg-white p-1.5 shadow-sm z-40">
                    <div className="px-3 py-2 border-b border-[#E5E7EB]">
                      <p className="text-xs font-bold text-[#1A1D21] truncate">{auth.user.name}</p>
                      <p className="text-[11px] text-[#6B7280] truncate">{auth.user.email}</p>
                    </div>
                    {auth.user.role === 'admin' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setAdminDrawerOpen(true);
                        }}
                        className="min-h-[44px] w-full flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold text-[#1A1D21] hover:bg-[#F5F6F7]"
                      >
                        <SlidersHorizontal className="h-4 w-4 text-[#0B6E4F]" />
                        Match Simulator
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="min-h-[44px] w-full flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold text-[#D92D20] hover:bg-[#F5F6F7]"
                    >
                      <LogOut className="h-4 w-4" />
                      Log out
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] rounded-lg bg-[#0B6E4F] px-3.5 text-xs font-semibold text-white hover:opacity-95"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Auto-dismissing non-shifting Wicket Toast */}
      <AnimatePresence>
        {wicketAlert ? (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
            className="fixed top-16 right-4 left-4 sm:left-auto sm:w-96 z-40 rounded-lg border border-[#D92D20] bg-white px-4 py-3 shadow-sm flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-[#D92D20]">
                {wicketAlert.title}
              </p>
              <p className="mt-0.5 text-xs text-[#1A1D21]">{wicketAlert.body}</p>
            </div>
            <button
              type="button"
              onClick={dismissWicketAlert}
              aria-label="Dismiss wicket alert"
              className="text-[#6B7280] hover:text-[#1A1D21] p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Mobile Compact Sticky Score Bar on non-Live tabs */}
      {activeTab !== 'live' ? (
        <div className="md:hidden">
          <CompactScoreBar match={match} />
        </div>
      ) : null}

      <main className="mx-auto max-w-[1360px] px-4 pt-4 space-y-4">
        {isOffline ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C4600A] bg-white px-4 py-2.5 text-xs text-[#1A1D21]"
          >
            <span>
              Offline mode — showing saved scorecard
              {offlineSavedAt
                ? ` (${new Date(offlineSavedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })})`
                : ''}
              .
            </span>
            <button
              type="button"
              onClick={loadInitialData}
              className="min-h-[36px] rounded-lg bg-[#0B6E4F] px-3 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        ) : wsStatus === 'reconnecting' ? (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-[#C4600A] bg-white px-4 py-2.5 text-xs text-[#1A1D21]"
          >
            <span>Connection interrupted. Reconnecting and syncing missed balls…</span>
            <button
              type="button"
              onClick={reconnectNow}
              className="min-h-[36px] rounded-lg bg-[#0B6E4F] px-3 text-xs font-semibold text-white"
            >
              Reconnect
            </button>
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-[#D92D20] bg-white px-4 py-3 text-xs text-[#D92D20]"
          >
            <span className="font-medium">{loadError}</span>
            <button
              type="button"
              onClick={loadInitialData}
              className="min-h-[36px] rounded-lg bg-[#D92D20] px-3 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Mobile View (< 768px) */}
        <div className="md:hidden space-y-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
            >
              {activeTab === 'live' ? (
                <>
                  <Scoreboard match={match} recentBalls={currentCycleBalls} />
                  <BallFeed
                    balls={currentCycleBalls}
                    previousBalls={previousCycleBalls}
                    loading={loading}
                  />
                </>
              ) : null}

              {activeTab === 'scorecard' ? (
                <ScorecardTable
                  match={match}
                  previousSummaries={previousSummaries}
                  loading={loading}
                />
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
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Tablet (2-col: 768px-1023px) & Desktop (1024px+ / 1440px+) */}
        <div className="hidden md:grid md:grid-cols-12 md:gap-4 md:items-start">
          <div className="md:col-span-7 lg:col-span-7 space-y-4">
            <Scoreboard match={match} recentBalls={currentCycleBalls} />

            {/* Tablet-only switcher between Commentary & Scorecard */}
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMainView('feed')}
                className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  mainView === 'feed'
                    ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                    : 'border-[#E5E7EB] bg-white text-[#6B7280]'
                }`}
              >
                Commentary
              </button>
              <button
                type="button"
                onClick={() => setMainView('scorecard')}
                className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  mainView === 'scorecard'
                    ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                    : 'border-[#E5E7EB] bg-white text-[#6B7280]'
                }`}
              >
                Scorecard
              </button>
            </div>

            {mainView === 'feed' ? (
              <BallFeed
                balls={currentCycleBalls}
                previousBalls={previousCycleBalls}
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

          <div className="md:col-span-5 lg:col-span-5 space-y-4">
            {/* Tablet side-panel switcher; Desktop shows Predict + Ask + Chat */}
            <div className="grid grid-cols-3 rounded-lg border border-[#E5E7EB] bg-white p-1 lg:hidden">
              {[
                { id: 'predict', label: 'Predict' },
                { id: 'chat', label: 'Chat' },
                { id: 'ask', label: 'Ask AI' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSideTab(item.id)}
                  className={`min-h-[40px] rounded-md text-xs font-semibold ${
                    sideTab === item.id ? 'bg-[#0B6E4F] text-white' : 'text-[#6B7280]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className={sideTab === 'predict' ? 'block' : 'hidden lg:block'}>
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
            </div>

            <div className={sideTab === 'ask' ? 'block' : 'hidden lg:block'}>
              <AskTheMatch
                matchId={MATCH_ID}
                user={auth.user}
                token={auth.token}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            </div>

            <div className={sideTab === 'chat' ? 'block' : 'hidden lg:block'}>
              <FanChat
                matchId={MATCH_ID}
                messages={chatMessages}
                user={auth.user}
                token={auth.token}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Match sections"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[#E5E7EB] bg-white pb-safe md:hidden"
      >
        <div className="grid grid-cols-5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                  active ? 'text-[#0B6E4F]' : 'text-[#6B7280]'
                }`}
              >
                {active ? <span className="absolute top-0 inset-x-3 h-0.5 bg-[#0B6E4F]" /> : null}
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.id === 'predict' && hasOpenPrediction ? (
                  <span
                    aria-label="Prediction open"
                    className="absolute top-2 right-4 h-1.5 w-1.5 rounded-full bg-[#0B6E4F]"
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

      {auth.user?.role === 'admin' ? (
        <AdminDrawer
          open={adminDrawerOpen}
          onClose={() => setAdminDrawerOpen(false)}
          matchId={MATCH_ID}
          paused={match?.paused}
          token={auth.token}
        />
      ) : null}
    </div>
  );
}
