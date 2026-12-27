import { useState } from 'react';
import { motion } from 'motion/react';
import { formatBallOver, getEventChipClass } from './Scoreboard.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'boundaries', label: 'Boundaries' },
];

function groupBallsByOver(balls) {
  const groups = [];
  const byKey = new Map();

  for (const ball of balls) {
    const key = `${ball.innings}-${ball.over}`;
    if (!byKey.has(key)) {
      const group = {
        key,
        innings: ball.innings,
        over: ball.over,
        runs: 0,
        wickets: 0,
        balls: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    const g = byKey.get(key);
    g.balls.push(ball);
    g.runs += ball.totalRuns || 0;
    if (ball.isWicket) g.wickets += 1;
  }

  return groups;
}

function BallRow({ ball }) {
  return (
    <motion.li
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="flex items-start gap-3 px-4 py-3"
    >
      <div className="flex flex-col items-center shrink-0 w-10 pt-0.5">
        <span className="text-xs font-semibold text-[#6B7280] tabular-nums">
          {formatBallOver(ball)}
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
          <p className="text-xs font-semibold text-[#6B7280] truncate">
            {ball.bowler} to {ball.batter}
          </p>
          <span className="text-xs font-semibold text-[#1A1D21] tabular-nums shrink-0">
            {ball.scoreSnapshot?.runs ?? 0}/{ball.scoreSnapshot?.wickets ?? 0}
          </span>
        </div>
        <p className="mt-1 text-sm text-[#1A1D21] leading-snug">{ball.commentary}</p>
      </div>
    </motion.li>
  );
}

function OverGroupList({ groups }) {
  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <section
          key={group.key}
          aria-label={`Innings ${group.innings} Over ${group.over}`}
          className="rounded-lg border border-[#E5E7EB] bg-white overflow-hidden"
        >
          <div className="flex items-center justify-between bg-[#F5F6F7] px-4 py-2 border-b border-[#E5E7EB] text-xs">
            <span className="font-bold text-[#1A1D21]">
              Over {group.over} · Innings {group.innings}
            </span>
            <span className="font-semibold text-[#6B7280] tabular-nums">
              {group.runs} run{group.runs === 1 ? '' : 's'}
              {group.wickets > 0 ? ` · ${group.wickets} wkt${group.wickets === 1 ? '' : 's'}` : ''}
            </span>
          </div>
          <ul className="divide-y divide-[#E5E7EB]">
            {group.balls.map((ball) => (
              <BallRow key={ball.seq} ball={ball} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function applyBallFilter(list, filter) {
  if (filter === 'wickets') return list.filter((b) => b.isWicket);
  if (filter === 'boundaries') return list.filter((b) => b.runsBat === 4 || b.runsBat === 6);
  return list;
}

export function BallFeed({ balls, previousBalls = [], loading }) {
  const [filter, setFilter] = useState('all');
  const [showPrevious, setShowPrevious] = useState(false);

  if (loading) {
    return (
      <div className="space-y-3" aria-label="Loading commentary">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-lg border border-[#E5E7EB] bg-white p-4 animate-pulse space-y-2"
          >
            <div className="h-3 w-28 bg-[#E5E7EB] rounded" />
            <div className="h-4 w-3/4 bg-[#E5E7EB] rounded" />
          </div>
        ))}
      </div>
    );
  }

  const filteredCurrent = applyBallFilter(balls || [], filter);
  const currentGroups = groupBallsByOver(filteredCurrent);
  const previousGroups = groupBallsByOver(applyBallFilter(previousBalls || [], filter));

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filter commentary" className="flex items-center gap-2">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={active}
              className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                  : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#1A1D21]'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {currentGroups.length === 0 ? (
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#6B7280]">
          {filter === 'all'
            ? 'Waiting for the first delivery of this match.'
            : `No ${filter} recorded yet in this match.`}
        </div>
      ) : (
        <OverGroupList groups={currentGroups} />
      )}

      {previousGroups.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={() => setShowPrevious((v) => !v)}
            aria-expanded={showPrevious}
            className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#6B7280] hover:text-[#1A1D21] flex items-center justify-between"
          >
            <span>Previous Match Commentary ({previousBalls.length} balls)</span>
            <span>{showPrevious ? 'Hide' : 'Show'}</span>
          </button>
          {showPrevious ? (
            <div className="mt-3 opacity-85">
              <OverGroupList groups={previousGroups} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
