/**
 * Formats legal ball count into standard cricket overs notation (e.g. 14 -> "2.2").
 */
export function formatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(legalBalls || 0));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

/**
 * Computes current run rate (runs per over) rounded to 2 decimals.
 */
export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

/**
 * Computes required run rate for a 2nd-innings chase, or null if not applicable.
 */
export function calculateRequiredRunRate(target, runs, legalBalls, maxOvers) {
  if (!target || target <= 0) return null;
  const runsNeeded = target - runs;
  if (runsNeeded <= 0) return 0;
  const totalBalls = maxOvers * 6;
  const remainingBalls = totalBalls - legalBalls;
  if (remainingBalls <= 0) return null;
  return Number((runsNeeded / (remainingBalls / 6)).toFixed(2));
}

function createBatterEntry(name) {
  return {
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    out: false,
    dismissal: 'not out',
  };
}

function createBowlerEntry(name) {
  return {
    name,
    legalBalls: 0,
    overs: '0.0',
    maidens: 0,
    runs: 0,
    wickets: 0,
    economy: 0,
  };
}

/**
 * Computes complete batting, bowling, extras, partnership, and over-by-over
 * state for a single innings from its chronological ball list.
 */
export function buildInningsState(
  balls,
  { maxOvers = 10, rosterBatting = [], rosterBowling = [] } = {}
) {
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };

  const battersMap = new Map();
  const bowlersMap = new Map();
  const fallOfWickets = [];
  const overRunsMap = new Map();
  const overBowlerRunsMap = new Map();
  const overLegalCountMap = new Map();

  let striker = rosterBatting[0] || 'Batter 1';
  let nonStriker = rosterBatting[1] || 'Batter 2';
  let nextBatterIdx = 2;
  let currentBowler = rosterBowling[0] || 'Bowler 1';
  let lastCompletedOverBowler = null;

  const ensureBatter = (name) => {
    if (!battersMap.has(name)) {
      battersMap.set(name, createBatterEntry(name));
    }
    return battersMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, createBowlerEntry(name));
    }
    return bowlersMap.get(name);
  };

  if (sorted.length > 0) {
    ensureBatter(sorted[0].batter);
    ensureBatter(sorted[0].nonStriker);
    striker = sorted[0].batter;
    nonStriker = sorted[0].nonStriker;
    currentBowler = sorted[0].bowler;
  } else if (rosterBatting.length >= 2) {
    ensureBatter(striker);
    ensureBatter(nonStriker);
  }

  let partnershipRuns = 0;
  let partnershipBalls = 0;

  for (const ball of sorted) {
    const batEntry = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    const bowlEntry = ensureBowler(ball.bowler);

    striker = ball.batter;
    nonStriker = ball.nonStriker;
    currentBowler = ball.bowler;

    runs += ball.totalRuns;
    partnershipRuns += ball.totalRuns;

    // Extras accounting
    if (ball.extrasType === 'wide') extras.wides += ball.extrasRuns;
    if (ball.extrasType === 'noball') extras.noballs += ball.extrasRuns;
    if (ball.extrasType === 'bye') extras.byes += ball.extrasRuns;
    if (ball.extrasType === 'legbye') extras.legbyes += ball.extrasRuns;
    extras.total += ball.extrasRuns;

    // Batter stats: wides do not count as balls faced
    if (ball.extrasType !== 'wide') {
      batEntry.balls += 1;
      partnershipBalls += 1;
      batEntry.runs += ball.runsBat;
      if (ball.runsBat === 4) batEntry.fours += 1;
      if (ball.runsBat === 6) batEntry.sixes += 1;
    }

    // Bowler stats: byes & leg-byes are not charged to the bowler
    const bowlerConceded =
      ball.extrasType === 'bye' || ball.extrasType === 'legbye' ? ball.runsBat : ball.totalRuns;
    bowlEntry.runs += bowlerConceded;

    overRunsMap.set(ball.over, (overRunsMap.get(ball.over) || 0) + ball.totalRuns);
    overBowlerRunsMap.set(ball.over, (overBowlerRunsMap.get(ball.over) || 0) + bowlerConceded);

    if (ball.isLegal) {
      legalBalls += 1;
      bowlEntry.legalBalls += 1;
      overLegalCountMap.set(ball.over, (overLegalCountMap.get(ball.over) || 0) + 1);

      if (overLegalCountMap.get(ball.over) === 6) {
        if ((overBowlerRunsMap.get(ball.over) || 0) === 0) {
          bowlEntry.maidens += 1;
        }
        lastCompletedOverBowler = ball.bowler;
      }
    }

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outEntry = ensureBatter(outName);
      outEntry.out = true;
      outEntry.dismissal =
        ball.wicketType === 'run out' ? 'run out' : `${ball.wicketType || 'out'} b ${ball.bowler}`;

      // Run-outs are not credited to the bowler
      if (ball.wicketType !== 'run out') {
        bowlEntry.wickets += 1;
      }

      fallOfWickets.push({
        wicket: wickets,
        batter: outName,
        runs,
        over: ball.displayOver,
      });

      partnershipRuns = 0;
      partnershipBalls = 0;

      // Bring in next available batter if innings continues
      const nextName = rosterBatting[nextBatterIdx] || `Batter ${nextBatterIdx + 1}`;
      nextBatterIdx += 1;
      if (wickets < 10) {
        ensureBatter(nextName);
        if (outName === striker) {
          striker = nextName;
        } else {
          nonStriker = nextName;
        }
      }
    }

    // Strike rotation on odd runs (bat + byes/legbyes; for wide, extrasRuns - 1 ran)
    const crossedRuns =
      ball.extrasType === 'wide'
        ? Math.max(0, ball.extrasRuns - 1)
        : ball.runsBat +
          (ball.extrasType === 'bye' || ball.extrasType === 'legbye' ? ball.extrasRuns : 0);
    if (crossedRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    // End of over: swap strike and pick next bowler
    if (ball.isLegal && legalBalls % 6 === 0) {
      [striker, nonStriker] = [nonStriker, striker];
      const completedOver = Math.floor(legalBalls / 6);
      if (rosterBowling.length > 0) {
        const bowlOffset = rosterBowling.length >= 5 ? 4 : 0;
        const idx = (bowlOffset + completedOver) % rosterBowling.length;
        let candidate = rosterBowling[idx];
        if (candidate === lastCompletedOverBowler && rosterBowling.length > 1) {
          candidate = rosterBowling[(idx + 1) % rosterBowling.length];
        }
        currentBowler = candidate;
      }
    }
  }

  const batters = [...battersMap.values()].map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0,
  }));

  const bowlers = [...bowlersMap.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? Number((bw.runs / (bw.legalBalls / 6)).toFixed(2)) : 0,
  }));

  const maxLegalBalls = maxOvers * 6;
  const isInningsComplete = wickets >= 10 || legalBalls >= maxLegalBalls;
  const currentOver = Math.min(maxOvers, Math.floor(legalBalls / 6) + 1);

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extras,
    batters,
    bowlers,
    fallOfWickets,
    partnership: { runs: partnershipRuns, balls: partnershipBalls },
    striker,
    nonStriker,
    currentBowler,
    currentOver,
    legalBallsInCurrentOver: legalBalls % 6,
    isInningsComplete,
    overRuns: Object.fromEntries(overRunsMap),
    lastSixBalls: sorted.slice(-6),
  };
}

/**
 * Computes the full live match snapshot for REST and WebSocket payloads.
 */
export function computeMatchSnapshot(match, cycleBalls) {
  const innings1Balls = cycleBalls.filter((b) => b.innings === 1);
  const innings2Balls = cycleBalls.filter((b) => b.innings === 2);

  const innings1Team = match.teamA;
  const innings2Team = match.teamB;

  const innings1 = buildInningsState(innings1Balls, {
    maxOvers: match.maxOvers,
    rosterBatting: match.rosterA,
    rosterBowling: match.rosterB,
  });

  const innings2 = buildInningsState(innings2Balls, {
    maxOvers: match.maxOvers,
    rosterBatting: match.rosterB,
    rosterBowling: match.rosterA,
  });

  const active = match.currentInnings === 2 ? innings2 : innings1;
  const requiredRunRate =
    match.currentInnings === 2
      ? calculateRequiredRunRate(match.target, innings2.runs, innings2.legalBalls, match.maxOvers)
      : null;

  return {
    id: match._id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    shortA: match.shortA,
    shortB: match.shortB,
    format: match.format,
    maxOvers: match.maxOvers,
    status: match.status,
    cycle: match.cycle,
    currentInnings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    target: match.target,
    tossInfo: match.tossInfo,
    result: match.result,
    latestSeq: match.latestSeq,
    openPrediction: match.openPrediction,
    paused: Boolean(match.paused),
    score: {
      runs: active.runs,
      wickets: active.wickets,
      overs: active.overs,
      runRate: active.runRate,
      requiredRunRate,
    },
    innings: {
      1: { team: innings1Team, ...innings1 },
      2: { team: innings2Team, ...innings2 },
    },
    recentBalls: [...cycleBalls].sort((a, b) => a.seq - b.seq).slice(-12),
  };
}
