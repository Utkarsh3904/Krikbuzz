import { useState } from 'react';
import { Lock, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api.js';

const BUCKETS = [
  { value: '0-5', label: '0–5', hint: 'Tight' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big over' },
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

  const activeCycle = openPrediction?.cycle;
  const currentMatchPred = openPrediction
    ? myPredictions.find(
        (p) =>
          p.cycle === openPrediction.cycle &&
          p.innings === openPrediction.innings &&
          p.over === openPrediction.over
      )
    : null;

  const currentCyclePicks = activeCycle
    ? myPredictions.filter((p) => p.cycle === activeCycle)
    : myPredictions;
  const previousCyclePicks = activeCycle
    ? myPredictions.filter((p) => p.cycle !== activeCycle)
    : [];

  async function submitBucket(bucket) {
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    if (!openPrediction || openPrediction.locked || currentMatchPred) return;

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
      setSuccess(`Pick locked: ${bucket} runs for Over ${openPrediction.over}.`);
      onPredicted(data.prediction);
    } catch (err) {
      setError(err.message || 'Could not submit prediction');
    } finally {
      setSubmitting(false);
    }
  }

  const isLocked = !openPrediction || openPrediction.locked;
  const stateBadge = currentMatchPred
    ? { text: `Selected: ${currentMatchPred.bucket}`, cls: 'bg-[#0B6E4F]/10 text-[#0B6E4F]' }
    : isLocked
      ? {
          text: `Over ${openPrediction?.over ?? '-'} Locked`,
          cls: 'bg-[#D92D20]/10 text-[#D92D20]',
        }
      : {
          text: `Inn ${openPrediction.innings} · Over ${openPrediction.over} Open`,
          cls: 'bg-[#0B6E4F]/10 text-[#0B6E4F]',
        };

  return (
    <div className="space-y-4">
      <section
        aria-label="Over prediction"
        className="rounded-lg border border-[#E5E7EB] bg-white p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#1A1D21]">Predict Next Over</h3>
          <span
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${stateBadge.cls}`}
          >
            {isLocked && !currentMatchPred ? <Lock className="h-3 w-3" /> : null}
            {currentMatchPred ? <CheckCircle2 className="h-3 w-3" /> : null}
            {stateBadge.text}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>
            Exact <strong className="text-[#0B6E4F]">10 pts</strong> · Adjacent{' '}
            <strong className="text-[#C4600A]">3 pts</strong>
          </span>
          <span className="tabular-nums">
            {isLocked
              ? 'Locked until next over opens'
              : `Locks when Over ${openPrediction.over} starts (${6 - legalBallsInOver} balls left)`}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => {
            const isSelected = currentMatchPred?.bucket === b.value;
            const disabled = submitting || isLocked || Boolean(currentMatchPred);
            return (
              <button
                key={b.value}
                type="button"
                disabled={disabled}
                onClick={() => submitBucket(b.value)}
                className={`min-h-[52px] rounded-lg border px-2 py-2 text-center transition focus:outline-none focus:ring-2 focus:ring-[#0B6E4F] ${
                  isSelected
                    ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                    : disabled
                      ? 'border-[#E5E7EB] bg-[#F5F6F7] text-[#9CA3AF] cursor-not-allowed'
                      : 'border-[#E5E7EB] bg-white text-[#1A1D21] hover:border-[#0B6E4F]'
                }`}
              >
                <div className="font-score text-lg font-bold leading-tight">{b.label}</div>
                <div className={`text-[11px] ${isSelected ? 'text-white/90' : 'text-[#6B7280]'}`}>
                  {b.hint}
                </div>
              </button>
            );
          })}
        </div>

        {!user ? (
          <p className="text-xs text-[#6B7280]">
            <button
              type="button"
              onClick={onRequireAuth}
              className="font-semibold text-[#0B6E4F] underline hover:opacity-80"
            >
              Sign in
            </button>{' '}
            to submit your prediction before the over begins.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs font-medium text-[#D92D20]">
            {error}
          </p>
        ) : null}
        {success ? <p className="text-xs font-medium text-[#0B6E4F]">{success}</p> : null}

        {currentCyclePicks.length > 0 ? (
          <div className="border-t border-[#E5E7EB] pt-3 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Current Match Picks
            </p>
            <ul className="divide-y divide-[#E5E7EB]">
              {currentCyclePicks.slice(0, 4).map((p) => (
                <li
                  key={p._id}
                  className="flex items-center justify-between py-1.5 text-xs tabular-nums"
                >
                  <span className="text-[#1A1D21]">
                    Inn {p.innings} · Over {p.over}: <strong>{p.bucket}</strong>
                  </span>
                  {p.status === 'scored' ? (
                    <span
                      className={`font-bold ${
                        p.pointsAwarded > 0 ? 'text-[#0B6E4F]' : 'text-[#6B7280]'
                      }`}
                    >
                      +{p.pointsAwarded} pts ({p.actualRuns} runs)
                    </span>
                  ) : (
                    <span className="text-[#6B7280]">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {previousCyclePicks.length > 0 ? (
          <div className="border-t border-[#E5E7EB] pt-2.5">
            <p className="text-[11px] font-medium text-[#6B7280]">
              Previous match picks: {previousCyclePicks.length} archived
            </p>
          </div>
        ) : null}
      </section>

      <section
        aria-label="Prediction leaderboard"
        className="rounded-lg border border-[#E5E7EB] bg-white p-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#1A1D21]">Match Leaderboard</h3>
          <span className="text-[11px] font-medium text-[#6B7280]">Current match</span>
        </div>

        {loading && (!leaderboard || leaderboard.length === 0) ? (
          <div className="mt-3 space-y-2 animate-pulse">
            <div className="h-6 bg-[#E5E7EB] rounded" />
            <div className="h-6 bg-[#E5E7EB] rounded" />
          </div>
        ) : !leaderboard || leaderboard.length === 0 ? (
          <p className="mt-2 text-xs text-[#6B7280]">
            No scored predictions yet in this match. Predict an over to climb the standings.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[#E5E7EB]">
            {leaderboard.slice(0, 10).map((row) => {
              const isMe = user && row.userId === user.id;
              return (
                <li
                  key={row.userId}
                  className={`flex items-center justify-between py-2 px-2 -mx-2 rounded text-xs tabular-nums ${
                    isMe ? 'bg-[#0B6E4F]/8' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${
                        isMe
                          ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                          : 'border-[#E5E7EB] bg-[#F5F6F7] text-[#1A1D21]'
                      }`}
                    >
                      {row.rank}
                    </span>
                    <span className="font-semibold text-[#1A1D21] truncate">
                      {row.name}
                      {isMe ? (
                        <span className="ml-1.5 text-[10px] font-bold text-[#0B6E4F]">(You)</span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[#6B7280]">{row.exactHits} exact</span>
                    <span className="font-bold text-[#0B6E4F]">{row.points} pts</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
