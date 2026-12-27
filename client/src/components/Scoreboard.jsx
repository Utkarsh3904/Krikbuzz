import { motion } from 'motion/react';

export function getEventChipClass(tag) {
  if (tag === 'W') return 'bg-[#D92D20] text-white border-[#D92D20]';
  if (tag === '6') return 'bg-[#C4600A] text-white border-[#C4600A]';
  if (tag === '4') return 'bg-[#1570EF] text-white border-[#1570EF]';
  if (tag === 'WD' || tag === 'NB') return 'bg-[#F5F6F7] text-[#1A1D21] border-[#D1D5DB]';
  return 'bg-[#F5F6F7] text-[#1A1D21] border-[#E5E7EB]';
}

/**
 * Formats delivery over label so the 6th legal ball displays as X.6 (e.g. 5.6)
 * instead of rolling over to 6.0.
 */
export function formatBallOver(ball) {
  if (!ball || typeof ball.over !== 'number' || typeof ball.ballInOver !== 'number') {
    return ball?.displayOver || '0.0';
  }
  return `${ball.over - 1}.${ball.ballInOver}`;
}

function TeamFlag({ team }) {
  const name = (team || '').toLowerCase();
  if (name.includes('india')) {
    return (
      <svg
        viewBox="0 0 24 16"
        aria-hidden="true"
        className="h-3.5 w-5 rounded-[2px] border border-[#E5E7EB] shrink-0"
      >
        <rect width="24" height="5.33" y="0" fill="#FF9933" />
        <rect width="24" height="5.34" y="5.33" fill="#FFFFFF" />
        <rect width="24" height="5.33" y="10.67" fill="#138808" />
        <circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" strokeWidth="0.8" />
      </svg>
    );
  }
  if (name.includes('australia')) {
    return (
      <svg
        viewBox="0 0 24 16"
        aria-hidden="true"
        className="h-3.5 w-5 rounded-[2px] border border-[#E5E7EB] shrink-0"
      >
        <rect width="24" height="16" fill="#012169" />
        <rect width="10" height="7" fill="#012169" />
        <path d="M0 3.5h10M5 0v7" stroke="#FFFFFF" strokeWidth="1.5" />
        <path d="M0 3.5h10M5 0v7" stroke="#C8102E" strokeWidth="0.8" />
        <circle cx="17" cy="5" r="1" fill="#FFFFFF" />
        <circle cx="19" cy="10" r="1" fill="#FFFFFF" />
        <circle cx="15" cy="11" r="1.2" fill="#FFFFFF" />
      </svg>
    );
  }
  return (
    <span className="inline-flex h-4 w-5 items-center justify-center rounded-[2px] border border-[#E5E7EB] bg-[#F5F6F7] text-[9px] font-bold text-[#1A1D21] shrink-0">
      {(team || 'TM').slice(0, 3).toUpperCase()}
    </span>
  );
}

export function CompactScoreBar({ match }) {
  if (!match) return null;

  const activeInnings = match.innings?.[match.currentInnings] || {};
  const runsNeeded = match.target ? Math.max(0, match.target - (match.score?.runs ?? 0)) : null;
  const ballsLeft = Math.max(0, (match.maxOvers || 10) * 6 - (activeInnings.legalBalls ?? 0));

  return (
    <div
      aria-label="Compact scoreboard"
      className="sticky top-14 z-20 border-b border-[#E5E7EB] bg-white px-4 py-2.5 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 min-w-0">
        <TeamFlag team={match.battingTeam} />
        <span className="text-sm font-semibold text-[#1A1D21] truncate">{match.battingTeam}</span>
        <span className="font-score text-xl font-bold text-[#1A1D21]">
          {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
        </span>
        <span className="text-xs font-medium text-[#6B7280] tabular-nums">
          ({match.score?.overs ?? '0.0'}/{match.maxOvers})
        </span>
      </div>
      <div className="flex items-center gap-3 text-xs text-[#6B7280] tabular-nums shrink-0">
        {runsNeeded !== null ? (
          <span className="font-semibold text-[#0B6E4F]">
            Need {runsNeeded} off {ballsLeft}b
          </span>
        ) : (
          <span>CRR {(match.score?.runRate ?? 0).toFixed(2)}</span>
        )}
      </div>
    </div>
  );
}

export function Scoreboard({ match, recentBalls }) {
  if (!match) {
    return (
      <section
        aria-label="Scoreboard loading"
        className="rounded-lg border border-[#E5E7EB] bg-white p-4 animate-pulse space-y-3"
      >
        <div className="h-3.5 w-40 bg-[#E5E7EB] rounded" />
        <div className="h-9 w-52 bg-[#E5E7EB] rounded" />
        <div className="h-4 w-full bg-[#E5E7EB] rounded" />
      </section>
    );
  }

  const inn1 = match.innings?.[1] || {};
  const inn2 = match.innings?.[2] || {};
  const activeInnings = match.innings?.[match.currentInnings] || {};
  const batters = activeInnings.batters || [];
  const bowlers = activeInnings.bowlers || [];
  const strikerStats = batters.find((b) => b.name === activeInnings.striker);
  const nonStrikerStats = batters.find((b) => b.name === activeInnings.nonStriker);
  const bowlerStats = bowlers.find((bw) => bw.name === activeInnings.currentBowler);
  const lastSix = (recentBalls || []).slice(0, 6).reverse();
  const scoreKey = `${match.currentInnings}-${match.score?.runs ?? 0}-${match.score?.wickets ?? 0}`;

  const runsNeeded = match.target ? Math.max(0, match.target - (match.score?.runs ?? 0)) : null;
  const ballsRemaining = Math.max(0, (match.maxOvers || 10) * 6 - (activeInnings.legalBalls ?? 0));

  return (
    <section
      aria-label="Live Scoreboard"
      aria-live="polite"
      className="rounded-lg border border-[#E5E7EB] bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
        <span className="font-semibold uppercase tracking-wide text-[#0B6E4F]">
          {match.format} · Innings {match.currentInnings}
        </span>
        <span className="truncate">{match.tossInfo}</span>
      </div>

      {/* Both teams summary row */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-2.5 text-xs">
        <div className="flex items-center gap-2">
          <TeamFlag team={match.teamA} />
          <span
            className={
              match.currentInnings === 1 ? 'font-bold text-[#1A1D21]' : 'font-medium text-[#6B7280]'
            }
          >
            {match.shortA || match.teamA}
          </span>
          <span className="font-score text-base font-bold text-[#1A1D21]">
            {inn1.runs ?? 0}/{inn1.wickets ?? 0}
          </span>
          <span className="text-[#6B7280] tabular-nums">({inn1.overs ?? '0.0'})</span>
        </div>

        <div className="flex items-center gap-2">
          <TeamFlag team={match.teamB} />
          <span
            className={
              match.currentInnings === 2 ? 'font-bold text-[#1A1D21]' : 'font-medium text-[#6B7280]'
            }
          >
            {match.shortB || match.teamB}
          </span>
          {match.currentInnings === 2 || (inn2.legalBalls ?? 0) > 0 ? (
            <>
              <span className="font-score text-base font-bold text-[#1A1D21]">
                {inn2.runs ?? 0}/{inn2.wickets ?? 0}
              </span>
              <span className="text-[#6B7280] tabular-nums">({inn2.overs ?? '0.0'})</span>
            </>
          ) : (
            <span className="text-[#6B7280]">Yet to bat</span>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <TeamFlag team={match.battingTeam} />
            <p className="text-sm font-semibold text-[#1A1D21]">{match.battingTeam} Batting</p>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <motion.span
              key={scoreKey}
              initial={{ backgroundColor: 'rgba(11, 110, 79, 0.14)' }}
              animate={{ backgroundColor: 'rgba(11, 110, 79, 0)' }}
              transition={{ duration: 0.25 }}
              className="font-score text-4xl sm:text-[42px] font-bold leading-none tracking-tight text-[#1A1D21] rounded px-1 -mx-1"
            >
              {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
            </motion.span>
            <span className="text-base font-medium text-[#6B7280] tabular-nums">
              ({match.score?.overs ?? '0.0'} / {match.maxOvers} ov)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5 text-right tabular-nums">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">CRR</p>
            <p className="font-score text-xl font-bold text-[#1A1D21]">
              {(match.score?.runRate ?? 0).toFixed(2)}
            </p>
          </div>
          {match.target ? (
            <>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                  Target
                </p>
                <p className="font-score text-xl font-bold text-[#0B6E4F]">{match.target}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                  RRR
                </p>
                <p className="font-score text-xl font-bold text-[#D92D20]">
                  {(match.score?.requiredRunRate ?? 0).toFixed(2)}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {runsNeeded !== null ? (
        <p className="mt-2 text-xs font-semibold text-[#0B6E4F] tabular-nums">
          {match.battingTeam} need {runsNeeded} run{runsNeeded === 1 ? '' : 's'} from{' '}
          {ballsRemaining} ball{ballsRemaining === 1 ? '' : 's'} to win
        </p>
      ) : null}

      <div className="mt-3 border-t border-[#E5E7EB] pt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#6B7280] tabular-nums">
          <span>
            <strong className="text-[#1A1D21] font-semibold">
              {activeInnings.striker || '—'}*
            </strong>{' '}
            {strikerStats ? (
              <span className="text-[#1A1D21] font-medium">
                {strikerStats.runs} ({strikerStats.balls})
              </span>
            ) : null}
          </span>
          <span>
            {activeInnings.nonStriker || '—'}{' '}
            {nonStrikerStats ? `${nonStrikerStats.runs} (${nonStrikerStats.balls})` : ''}
          </span>
          <span>
            P&apos;ship{' '}
            <strong className="text-[#1A1D21]">
              {activeInnings.partnership?.runs ?? 0} ({activeInnings.partnership?.balls ?? 0})
            </strong>
          </span>
          <span>
            Bowl:{' '}
            <strong className="text-[#1A1D21]">
              {activeInnings.currentBowler || '—'}
              {bowlerStats
                ? ` ${bowlerStats.wickets}-${bowlerStats.runs} (${bowlerStats.overs})`
                : ''}
            </strong>
          </span>
        </div>

        <div className="flex items-center md:justify-end gap-1.5" aria-label="Recent deliveries">
          <span className="text-[11px] font-medium text-[#6B7280] mr-1">Recent</span>
          {lastSix.length === 0 ? (
            <span className="text-[#6B7280]">Waiting for first ball</span>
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
