export function getEventChipClass(tag) {
  if (tag === 'W') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (tag === '6') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (tag === '4') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (tag === 'WD' || tag === 'NB') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

export function Scoreboard({ match, recentBalls }) {
  if (!match) {
    return (
      <section
        aria-label="Scoreboard loading"
        className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 animate-pulse"
      >
        <div className="h-4 w-40 bg-slate-800 rounded mb-3" />
        <div className="h-8 w-56 bg-slate-800 rounded mb-3" />
        <div className="h-4 w-full bg-slate-800 rounded" />
      </section>
    );
  }

  const activeInnings = match.innings?.[match.currentInnings] || {};
  const batters = activeInnings.batters || [];
  const bowlers = activeInnings.bowlers || [];
  const strikerStats = batters.find((b) => b.name === activeInnings.striker);
  const nonStrikerStats = batters.find((b) => b.name === activeInnings.nonStriker);
  const bowlerStats = bowlers.find((bw) => bw.name === activeInnings.currentBowler);
  const lastSix = (recentBalls || []).slice(0, 6).reverse();

  return (
    <section
      aria-label="Live Scoreboard"
      aria-live="polite"
      className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-3.5 sm:p-4 shadow-lg shadow-black/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span className="font-semibold text-emerald-400">
          {match.format} · Innings {match.currentInnings} · Cycle #{match.cycle}
        </span>
        <span className="text-[11px] truncate">{match.tossInfo}</span>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3 sm:gap-4">
        <div>
          <p className="text-xs sm:text-sm font-medium text-slate-300">
            <span className="text-white font-semibold">{match.battingTeam}</span>{' '}
            <span className="text-slate-500">vs</span> {match.bowlingTeam}
          </p>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
            </span>
            <span className="text-sm sm:text-lg font-medium text-slate-300">
              ({match.score?.overs ?? '0.0'} / {match.maxOvers} ov)
            </span>
          </div>
        </div>

        <div className="flex gap-4 text-right tabular-nums">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">CRR</p>
            <p className="text-base font-bold text-emerald-300">
              {(match.score?.runRate ?? 0).toFixed(2)}
            </p>
          </div>
          {match.target ? (
            <>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Target</p>
                <p className="text-base font-bold text-amber-300">{match.target}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">RRR</p>
                <p className="text-base font-bold text-rose-300">
                  {(match.score?.requiredRunRate ?? 0).toFixed(2)}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {match.result ? (
        <p className="mt-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-300">
          Previous cycle result: {match.result}
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 border-t border-slate-800/80 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-slate-300 tabular-nums">
          <span>
            <strong className="text-white">{activeInnings.striker || '—'}</strong>*{' '}
            {strikerStats ? (
              <span className="text-emerald-300">
                {strikerStats.runs}({strikerStats.balls})
              </span>
            ) : null}
          </span>
          <span className="text-slate-400">
            {activeInnings.nonStriker || '—'}{' '}
            {nonStrikerStats ? `${nonStrikerStats.runs}(${nonStrikerStats.balls})` : ''}
          </span>
          <span className="text-slate-500">
            P&apos;ship:{' '}
            <span className="text-slate-300">
              {activeInnings.partnership?.runs ?? 0}({activeInnings.partnership?.balls ?? 0})
            </span>
          </span>
          <span className="text-slate-500">
            Bowl:{' '}
            <span className="text-slate-200">
              {activeInnings.currentBowler || '—'}
              {bowlerStats
                ? ` ${bowlerStats.wickets}-${bowlerStats.runs} (${bowlerStats.overs})`
                : ''}
            </span>
          </span>
        </div>

        <div className="flex items-center md:justify-end gap-1.5" aria-label="Last 6 deliveries">
          <span className="text-[11px] text-slate-500 mr-1">Recent:</span>
          {lastSix.length === 0 ? (
            <span className="text-slate-500">Waiting for first ball…</span>
          ) : (
            lastSix.map((ball) => (
              <span
                key={ball.seq}
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${getEventChipClass(
                  ball.eventTag
                )}`}
              >
                {ball.eventTag}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
