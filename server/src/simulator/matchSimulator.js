import { Match, Ball } from '../models/index.js';
import { buildInningsState, computeMatchSnapshot, formatOvers } from '../cricket/engine.js';
import { config } from '../config.js';

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

function pickRandomOutcome(isChasePressure) {
  const roll = Math.random();
  if (roll < 0.05) return { runsBat: 0, extrasType: 'wide', extrasRuns: 1, isWicket: false };
  if (roll < 0.07) return { runsBat: 1, extrasType: 'noball', extrasRuns: 1, isWicket: false };
  if (roll < 0.09) return { runsBat: 0, extrasType: 'legbye', extrasRuns: 1, isWicket: false };
  if (roll < 0.14) {
    const wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
    return { runsBat: 0, extrasType: null, extrasRuns: 0, isWicket: true, wicketType };
  }
  if (roll < 0.36) return { runsBat: 0, extrasType: null, extrasRuns: 0, isWicket: false };
  if (roll < 0.66) return { runsBat: 1, extrasType: null, extrasRuns: 0, isWicket: false };
  if (roll < 0.78) return { runsBat: 2, extrasType: null, extrasRuns: 0, isWicket: false };
  if (roll < (isChasePressure ? 0.89 : 0.91)) {
    return { runsBat: 4, extrasType: null, extrasRuns: 0, isWicket: false };
  }
  return { runsBat: 6, extrasType: null, extrasRuns: 0, isWicket: false };
}

function deriveEventTag({ runsBat, extrasType, isWicket }) {
  if (isWicket) return 'W';
  if (extrasType === 'wide') return 'WD';
  if (extrasType === 'noball') return 'NB';
  if (extrasType === 'bye') return 'B';
  if (extrasType === 'legbye') return 'LB';
  return String(runsBat);
}

function buildTemplateCommentary({
  batter,
  bowler,
  runsBat,
  extrasType,
  extrasRuns,
  isWicket,
  wicketType,
  totalRuns,
}) {
  if (isWicket) {
    return `OUT! ${batter} is ${wicketType || 'dismissed'} off ${bowler}!`;
  }
  if (extrasType === 'wide') return `Wide down leg by ${bowler}, ${extrasRuns} extra.`;
  if (extrasType === 'noball') return `No-ball from ${bowler}! ${totalRuns} added to the total.`;
  if (extrasType === 'bye' || extrasType === 'legbye') {
    return `${extrasRuns} ${extrasType} taken off ${bowler}.`;
  }
  if (runsBat === 6) return `SIX! ${batter} launches ${bowler} high over the ropes!`;
  if (runsBat === 4) return `FOUR! Crisp drive from ${batter} off ${bowler}.`;
  if (runsBat === 0) return `Dot ball, tight line from ${bowler} to ${batter}.`;
  return `${batter} works ${bowler} for ${runsBat} run${runsBat === 1 ? '' : 's'}.`;
}

/**
 * Manages the always-live demo match simulation loop and admin /simulate steps.
 */
export function createMatchSimulator({
  matchId = 'demo',
  intervalMs = config.simIntervalMs,
  acquireLeadership = null,
  onBall = null,
  onOverComplete = null,
  onInningsComplete = null,
  onCycleReset = null,
} = {}) {
  let timer = null;
  let stepping = false;

  async function bowlNextBall(customInput = null) {
    if (stepping) return null;
    stepping = true;

    try {
      const match = await Match.findById(matchId);
      if (!match) {
        throw Object.assign(new Error(`Match "${matchId}" not found`), { status: 404 });
      }

      const cycleBalls = await Ball.find({ matchId, cycle: match.cycle }).sort({ seq: 1 }).lean();
      const currentInnings = match.currentInnings;
      const inningsBalls = cycleBalls.filter((b) => b.innings === currentInnings);

      const rosterBatting = currentInnings === 1 ? match.rosterA : match.rosterB;
      const rosterBowling = currentInnings === 1 ? match.rosterB : match.rosterA;

      const inningsState = buildInningsState(inningsBalls, {
        maxOvers: match.maxOvers,
        rosterBatting,
        rosterBowling,
      });

      const overNumber = Math.min(match.maxOvers, Math.floor(inningsState.legalBalls / 6) + 1);
      const isFirstBallOfOver = inningsBalls.every((b) => b.over !== overNumber);

      // Atomic lock BEFORE bowling ball 1 of this over so predictions never race ball 1
      if (isFirstBallOfOver) {
        await Match.updateOne(
          {
            _id: matchId,
            'openPrediction.cycle': match.cycle,
            'openPrediction.innings': currentInnings,
            'openPrediction.over': overNumber,
          },
          { $set: { 'openPrediction.locked': true } }
        );
      }

      const outcome = customInput
        ? {
            runsBat: Number(customInput.runs ?? customInput.runsBat ?? 0),
            extrasType: customInput.extrasType ?? null,
            extrasRuns: Number(customInput.extrasRuns ?? (customInput.extrasType ? 1 : 0)),
            isWicket: Boolean(customInput.isWicket),
            wicketType: customInput.wicketType || (customInput.isWicket ? 'caught' : null),
            dismissedBatter: customInput.dismissedBatter || null,
            batter: customInput.batter || inningsState.striker,
            nonStriker: customInput.nonStriker || inningsState.nonStriker,
            bowler: customInput.bowler || inningsState.currentBowler,
          }
        : {
            ...pickRandomOutcome(currentInnings === 2),
            batter: inningsState.striker,
            nonStriker: inningsState.nonStriker,
            bowler: inningsState.currentBowler,
          };

      const isLegal = outcome.extrasType !== 'wide' && outcome.extrasType !== 'noball';
      const totalRuns = outcome.runsBat + outcome.extrasRuns;
      const nextLegalBalls = inningsState.legalBalls + (isLegal ? 1 : 0);
      const nextWickets = inningsState.wickets + (outcome.isWicket ? 1 : 0);
      const nextScoreRuns = inningsState.runs + totalRuns;
      const displayOver = formatOvers(nextLegalBalls);
      const ballInOver = isLegal
        ? ((nextLegalBalls - 1) % 6) + 1
        : (inningsState.legalBalls % 6) + 1;

      const updatedMatch = await Match.findOneAndUpdate(
        { _id: matchId },
        { $inc: { latestSeq: 1 } },
        { new: true }
      );
      const seq = updatedMatch.latestSeq;

      const commentary = buildTemplateCommentary({
        ...outcome,
        totalRuns,
      });

      const ballDoc = await Ball.create({
        matchId,
        cycle: match.cycle,
        seq,
        innings: currentInnings,
        over: overNumber,
        ballInOver,
        displayOver,
        batter: outcome.batter,
        nonStriker: outcome.nonStriker,
        bowler: outcome.bowler,
        runsBat: outcome.runsBat,
        extrasType: outcome.extrasType,
        extrasRuns: outcome.extrasRuns,
        totalRuns,
        isLegal,
        isWicket: outcome.isWicket,
        wicketType: outcome.isWicket ? outcome.wicketType : null,
        dismissedBatter: outcome.isWicket ? outcome.dismissedBatter || outcome.batter : null,
        eventTag: deriveEventTag(outcome),
        scoreSnapshot: {
          runs: nextScoreRuns,
          wickets: nextWickets,
          overs: displayOver,
        },
        commentary,
        commentarySource: 'template',
      });

      const ball = ballDoc.toObject();
      const updatedCycleBalls = [...cycleBalls, ball];
      const updatedInningsBalls = [...inningsBalls, ball];

      const overFinished = isLegal && nextLegalBalls % 6 === 0;
      const targetChased = currentInnings === 2 && match.target && nextScoreRuns >= match.target;
      const inningsEnded =
        nextWickets >= 10 || nextLegalBalls >= match.maxOvers * 6 || targetChased;

      // Advance openPrediction or transition innings/cycle immediately (zero >3s pause!)
      if (!inningsEnded) {
        if (isFirstBallOfOver && overNumber < match.maxOvers) {
          await Match.updateOne(
            { _id: matchId },
            {
              $set: {
                openPrediction: {
                  cycle: match.cycle,
                  innings: currentInnings,
                  over: overNumber + 1,
                  locked: false,
                },
              },
            }
          );
        }
      } else if (currentInnings === 1) {
        await Match.updateOne(
          { _id: matchId },
          {
            $set: {
              status: 'live',
              currentInnings: 2,
              battingTeam: match.teamB,
              bowlingTeam: match.teamA,
              target: nextScoreRuns + 1,
              openPrediction: {
                cycle: match.cycle,
                innings: 2,
                over: 1,
                locked: false,
              },
            },
          }
        );
      } else {
        const resultText = targetChased
          ? `${match.teamB} won by ${10 - nextWickets} wicket${10 - nextWickets === 1 ? '' : 's'}`
          : nextScoreRuns === (match.target || 0) - 1
            ? 'Match tied!'
            : `${match.teamA} won by ${(match.target || 1) - 1 - nextScoreRuns} run${(match.target || 1) - 1 - nextScoreRuns === 1 ? '' : 's'}`;

        const nextCycle = match.cycle + 1;
        await Match.updateOne(
          { _id: matchId },
          {
            $set: {
              status: 'live',
              cycle: nextCycle,
              currentInnings: 1,
              battingTeam: match.teamA,
              bowlingTeam: match.teamB,
              target: null,
              result: resultText,
              openPrediction: {
                cycle: nextCycle,
                innings: 1,
                over: 1,
                locked: false,
              },
            },
          }
        );
      }

      const freshMatch = await Match.findById(matchId).lean();
      const snapshotBalls = inningsEnded && currentInnings === 2 ? [] : updatedCycleBalls;
      const snapshot = computeMatchSnapshot(freshMatch, snapshotBalls);

      if (onBall) {
        await onBall(ball, snapshot);
      }

      if ((overFinished || inningsEnded) && onOverComplete) {
        const overTotalRuns = updatedInningsBalls
          .filter((b) => b.over === overNumber)
          .reduce((sum, b) => sum + b.totalRuns, 0);
        await onOverComplete({
          matchId,
          cycle: match.cycle,
          innings: currentInnings,
          over: overNumber,
          actualRuns: overTotalRuns,
        });
      }

      if (inningsEnded && onInningsComplete) {
        await onInningsComplete({
          matchId,
          cycle: match.cycle,
          innings: currentInnings,
          battingTeam: currentInnings === 1 ? match.teamA : match.teamB,
          balls: updatedInningsBalls,
        });
      }

      if (inningsEnded && currentInnings === 2 && onCycleReset) {
        await onCycleReset(freshMatch);
      }

      return { ball, match: snapshot };
    } finally {
      stepping = false;
    }
  }

  async function setPaused(paused) {
    const updated = await Match.findByIdAndUpdate(
      matchId,
      { $set: { paused: Boolean(paused) } },
      { new: true }
    ).lean();
    if (!updated) {
      throw Object.assign(new Error(`Match "${matchId}" not found`), { status: 404 });
    }
    const cycleBalls = await Ball.find({ matchId, cycle: updated.cycle }).sort({ seq: 1 }).lean();
    return computeMatchSnapshot(updated, cycleBalls);
  }

  async function resetCycle() {
    const match = await Match.findById(matchId);
    if (!match) {
      throw Object.assign(new Error(`Match "${matchId}" not found`), { status: 404 });
    }
    const nextCycle = match.cycle + 1;
    const updated = await Match.findByIdAndUpdate(
      matchId,
      {
        $set: {
          status: 'live',
          cycle: nextCycle,
          currentInnings: 1,
          battingTeam: match.teamA,
          bowlingTeam: match.teamB,
          target: null,
          result: null,
          paused: false,
          openPrediction: { cycle: nextCycle, innings: 1, over: 1, locked: false },
        },
      },
      { new: true }
    ).lean();
    return computeMatchSnapshot(updated, []);
  }

  function start() {
    if (timer) return;
    const tickMs = Math.min(Math.max(500, intervalMs), 3000);
    timer = setInterval(async () => {
      try {
        if (acquireLeadership) {
          const isLeader = await acquireLeadership();
          if (!isLeader) return;
        }
        const match = await Match.findById(matchId).select('paused').lean();
        if (!match || match.paused) return;
        await bowlNextBall();
      } catch (err) {
        console.error('[simulator] Tick error:', err.message);
      }
    }, tickMs);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    bowlNextBall,
    setPaused,
    resetCycle,
  };
}
