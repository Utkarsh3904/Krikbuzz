import { useState } from 'react';
import { apiRequest } from '../api.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { value: '6-10', label: '6–10 runs', hint: 'Balanced over' },
  { value: '11+', label: '11+ runs', hint: 'Big over' },
];

export function PredictionPanel({
  matchId,
  openPrediction,
  legalBallsInOver = 0,
  user,
  token,
  myPredictions,
  leaderboard,
  loading = false,
  onPredicted,
  onRequireAuth,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const currentMatchPred = openPrediction
    ? myPredictions.find(
        (p) =>
          p.cycle === openPrediction.cycle &&
          p.innings === openPrediction.innings &&
          p.over === openPrediction.over
      )
    : null;

  async function submitBucket(bucket) {
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    if (!openPrediction || openPrediction.locked) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: {
          innings: openPrediction.innings,
          over: openPrediction.over,
          bucket,
        },
      });
      setSuccess(`Locked in ${bucket} for Over ${openPrediction.over}!`);
      onPredicted(data.prediction);
    } catch (err) {
      setError(err.message || 'Could not submit prediction');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section
        aria-label="Over prediction"
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Predict Next Over</h3>
          {openPrediction ? (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                openPrediction.locked
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {openPrediction.locked
                ? `Inn ${openPrediction.innings} Ov ${openPrediction.over} Locked`
                : `Inn ${openPrediction.innings} · Over ${openPrediction.over} Open`}
            </span>
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Exact = <strong className="text-emerald-300">10 pts</strong> · Adjacent ={' '}
            <strong className="text-amber-300">3 pts</strong>
          </span>
          <span className="tabular-nums text-[11px] text-slate-400">
            Current over: {legalBallsInOver}/6 balls
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => {
            const picked = currentMatchPred?.bucket === b.value;
            const disabled =
              submitting || !openPrediction || openPrediction.locked || Boolean(currentMatchPred);
            return (
              <button
                key={b.value}
                type="button"
                disabled={disabled}
                onClick={() => submitBucket(b.value)}
                className={`rounded-xl border p-2.5 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  picked
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                    : disabled
                      ? 'border-slate-800 bg-slate-900/50 text-slate-500 cursor-not-allowed'
                      : 'border-slate-700 bg-slate-800/80 text-slate-100 hover:border-emerald-500/60 hover:bg-slate-800'
                }`}
              >
                <div className="text-sm font-bold">{b.label}</div>
                <div className="text-[10px] text-slate-400">{b.hint}</div>
              </button>
            );
          })}
        </div>

        {!user ? (
          <p className="mt-2 text-[11px] text-slate-400">
            <button
              type="button"
              onClick={onRequireAuth}
              className="text-emerald-400 underline hover:text-emerald-300"
            >
              Sign in
            </button>{' '}
            to lock your prediction before the over starts.
          </p>
        ) : currentMatchPred ? (
          <p className="mt-2 text-[11px] text-emerald-300">
            Your pick <strong>{currentMatchPred.bucket}</strong> is locked for Over{' '}
            {currentMatchPred.over}.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="mt-2 text-xs text-rose-400">
            {error}
          </p>
        ) : null}
        {success ? <p className="mt-2 text-xs text-emerald-400">{success}</p> : null}

        {myPredictions.length > 0 ? (
          <div className="mt-3 border-t border-slate-800 pt-2.5 space-y-1">
            <p className="text-[11px] font-medium text-slate-400">Your Recent Picks</p>
            {myPredictions.slice(0, 4).map((p) => (
              <div
                key={p._id}
                className="flex items-center justify-between text-xs text-slate-300 tabular-nums"
              >
                <span>
                  C{p.cycle} · I{p.innings} Ov{p.over}: <strong>{p.bucket}</strong>
                </span>
                {p.status === 'scored' ? (
                  <span className="text-emerald-300 font-semibold">
                    +{p.pointsAwarded} pts ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-slate-500">Pending</span>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section
        aria-label="Prediction leaderboard"
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
      >
        <h3 className="text-sm font-semibold text-white">Leaderboard</h3>
        {loading && (!leaderboard || leaderboard.length === 0) ? (
          <div className="mt-2 space-y-2 animate-pulse">
            <div className="h-6 bg-slate-800 rounded" />
            <div className="h-6 bg-slate-800 rounded" />
          </div>
        ) : !leaderboard || leaderboard.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No scored predictions yet. Predict an over to climb the board!
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-800/80">
            {leaderboard.slice(0, 10).map((row) => (
              <li
                key={row.userId}
                className="flex items-center justify-between py-2 text-xs tabular-nums"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-300">
                    {row.rank}
                  </span>
                  <span className="font-medium text-slate-100 truncate">{row.name}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-slate-400">{row.exactHits} exact</span>
                  <span className="font-bold text-emerald-300">{row.points} pts</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
