import { getEventChipClass } from './Scoreboard.jsx';

export function BallFeed({ balls, loading }) {
  if (loading) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-16 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (!balls || balls.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
        No deliveries recorded yet in this window. Live balls will appear here every few seconds.
      </div>
    );
  }

  return (
    <ul className="space-y-2" aria-label="Ball by ball commentary">
      {balls.map((ball) => (
        <li
          key={ball.seq}
          className="flex items-start gap-3 rounded-xl border border-slate-800/90 bg-slate-900/70 p-3 transition-colors hover:border-slate-700"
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
      ))}
    </ul>
  );
}
