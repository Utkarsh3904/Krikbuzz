import { useState } from 'react';
import { getEventChipClass } from './Scoreboard.jsx';

function BallCard({ ball }) {
  const isHighlight = ball.isWicket || ball.runsBat === 4 || ball.runsBat === 6;

  return (
    <li
      className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
        ball.isWicket
          ? 'border-rose-500/40 bg-rose-950/20'
          : isHighlight
            ? 'border-emerald-500/30 bg-slate-900/90'
            : 'border-slate-800/90 bg-slate-900/70 hover:border-slate-700'
      }`}
    >
      <div className="flex flex-col items-center shrink-0 w-11">
        <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
          {ball.displayOver}
        </span>
        <span
          className={`mt-1 inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 text-xs font-bold tabular-nums ${getEventChipClass(
            ball.eventTag
          )}`}
        >
          {ball.eventTag}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-400 truncate">
            {ball.bowler} to {ball.batter}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {ball.commentarySource === 'gemini' ? (
              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                AI
              </span>
            ) : null}
            <span className="text-[11px] text-slate-500 tabular-nums">
              {ball.scoreSnapshot?.runs ?? 0}/{ball.scoreSnapshot?.wickets ?? 0}
            </span>
          </div>
        </div>
        <p className="mt-1 text-sm text-slate-100 leading-snug">{ball.commentary}</p>
      </div>
    </li>
  );
}

export function BallFeed({ balls, previousBalls = [], currentCycle, loading }) {
  const [showPrevious, setShowPrevious] = useState(false);

  if (loading) {
    return (
      <div className="space-y-2.5" aria-label="Loading commentary">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-16 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!balls || balls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
          {currentCycle
            ? `Cycle #${currentCycle} just started — waiting for the first delivery…`
            : 'No deliveries recorded yet. Live balls will appear here every few seconds.'}
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Current match commentary">
          {balls.map((ball) => (
            <BallCard key={ball.seq} ball={ball} />
          ))}
        </ul>
      )}

      {previousBalls.length > 0 ? (
        <div className="pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setShowPrevious((v) => !v)}
            aria-expanded={showPrevious}
            className="w-full rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-slate-700 flex items-center justify-between"
          >
            <span>Previous Match Cycle Deliveries ({previousBalls.length})</span>
            <span>{showPrevious ? 'Hide' : 'Show'}</span>
          </button>
          {showPrevious ? (
            <ul className="mt-2 space-y-2 opacity-75" aria-label="Previous cycle commentary">
              {previousBalls.map((ball) => (
                <BallCard key={ball.seq} ball={ball} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
