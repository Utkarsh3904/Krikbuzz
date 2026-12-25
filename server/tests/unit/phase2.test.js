import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import {
  formatOvers,
  calculateRunRate,
  calculateRequiredRunRate,
  buildInningsState,
  computeMatchSnapshot,
} from '../../src/cricket/engine.js';
import { signToken } from '../../src/auth/jwt.js';
import { createApp } from '../../src/app.js';

function makeBall(overrides) {
  return {
    matchId: 'demo',
    cycle: 1,
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    displayOver: '0.1',
    batter: 'R. Sharma',
    nonStriker: 'Y. Jaiswal',
    bowler: 'M. Starc',
    runsBat: 0,
    extrasType: null,
    extrasRuns: 0,
    totalRuns: 0,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedBatter: null,
    ...overrides,
  };
}

describe('Phase 2: Pure cricket scoring engine', () => {
  it('formats overs and calculates run rates accurately', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(14), '2.2');
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(12, 6), 12);
    assert.equal(calculateRunRate(15, 9), 10);
    assert.equal(calculateRequiredRunRate(100, 70, 30, 10), 6);
  });

  it('does not advance legal balls on wides or no-balls, and excludes byes from bowler runs', () => {
    const balls = [
      makeBall({ seq: 1, runsBat: 4, totalRuns: 4, displayOver: '0.1' }),
      makeBall({
        seq: 2,
        extrasType: 'wide',
        extrasRuns: 1,
        totalRuns: 1,
        isLegal: false,
        displayOver: '0.1',
      }),
      makeBall({
        seq: 3,
        runsBat: 2,
        extrasType: 'noball',
        extrasRuns: 1,
        totalRuns: 3,
        isLegal: false,
        displayOver: '0.1',
      }),
      makeBall({
        seq: 4,
        extrasType: 'legbye',
        extrasRuns: 1,
        totalRuns: 1,
        isLegal: true,
        displayOver: '0.2',
      }),
    ];

    const state = buildInningsState(balls, {
      maxOvers: 10,
      rosterBatting: ['R. Sharma', 'Y. Jaiswal', 'V. Kohli'],
      rosterBowling: ['M. Starc', 'P. Cummins'],
    });

    assert.equal(state.runs, 9);
    assert.equal(state.legalBalls, 2);
    assert.equal(state.overs, '0.2');
    assert.equal(state.extras.wides, 1);
    assert.equal(state.extras.noballs, 1);
    assert.equal(state.extras.legbyes, 1);
    assert.equal(state.extras.total, 3);

    const sharma = state.batters.find((b) => b.name === 'R. Sharma');
    // Faced seq 1 (legal), seq 3 (noball counts as ball faced), seq 4 (legbye); wide ignored
    assert.equal(sharma.balls, 3);
    assert.equal(sharma.runs, 6);

    const starc = state.bowlers.find((b) => b.name === 'M. Starc');
    // Charged 4 + 1 (wide) + 3 (noball) = 8; legbye excluded
    assert.equal(starc.runs, 8);
    assert.equal(starc.overs, '0.2');
  });

  it('credits wickets to bowler except run-outs, and rotates strike on odd runs & over end', () => {
    const balls = [
      makeBall({ seq: 1, runsBat: 1, totalRuns: 1, displayOver: '0.1' }),
      makeBall({
        seq: 2,
        batter: 'Y. Jaiswal',
        nonStriker: 'R. Sharma',
        isWicket: true,
        wicketType: 'run out',
        dismissedBatter: 'Y. Jaiswal',
        displayOver: '0.2',
      }),
      makeBall({
        seq: 3,
        batter: 'V. Kohli',
        nonStriker: 'R. Sharma',
        isWicket: true,
        wicketType: 'bowled',
        dismissedBatter: 'V. Kohli',
        displayOver: '0.3',
      }),
      makeBall({
        seq: 4,
        batter: 'S. Yadav',
        nonStriker: 'R. Sharma',
        runsBat: 0,
        totalRuns: 0,
        displayOver: '0.4',
      }),
      makeBall({
        seq: 5,
        batter: 'S. Yadav',
        nonStriker: 'R. Sharma',
        runsBat: 0,
        totalRuns: 0,
        displayOver: '0.5',
      }),
      makeBall({
        seq: 6,
        batter: 'S. Yadav',
        nonStriker: 'R. Sharma',
        runsBat: 0,
        totalRuns: 0,
        displayOver: '0.6',
      }),
    ];

    const state = buildInningsState(balls, {
      maxOvers: 10,
      rosterBatting: ['R. Sharma', 'Y. Jaiswal', 'V. Kohli', 'S. Yadav'],
      rosterBowling: ['M. Starc', 'P. Cummins'],
    });

    assert.equal(state.wickets, 2);
    assert.equal(state.overs, '1.0');
    // End of over swaps strike from S. Yadav to R. Sharma
    assert.equal(state.striker, 'R. Sharma');
    assert.equal(state.nonStriker, 'S. Yadav');
    // Only bowled counts as bowler wicket, not run out
    const starc = state.bowlers.find((b) => b.name === 'M. Starc');
    assert.equal(starc.wickets, 1);
    assert.equal(state.fallOfWickets.length, 2);
  });
});

describe('Phase 2: Match, Balls & Simulate HTTP contract', () => {
  let server;
  let baseUrl;
  let fanToken;
  let adminToken;

  const fakeMatch = {
    _id: 'demo',
    title: 'India vs Australia — Live T10 Showcase',
    teamA: 'India',
    teamB: 'Australia',
    shortA: 'IND',
    shortB: 'AUS',
    rosterA: ['R. Sharma', 'Y. Jaiswal', 'V. Kohli'],
    rosterB: ['T. Head', 'M. Marsh', 'M. Starc'],
    format: 'T10',
    maxOvers: 10,
    status: 'live',
    cycle: 1,
    currentInnings: 1,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    target: null,
    tossInfo: 'India won the toss',
    result: null,
    latestSeq: 2,
    openPrediction: { cycle: 1, innings: 1, over: 2, locked: false },
    paused: false,
  };

  const fakeBalls = [
    makeBall({ seq: 1, runsBat: 1, totalRuns: 1, displayOver: '0.1' }),
    makeBall({ seq: 2, runsBat: 6, totalRuns: 6, displayOver: '0.2' }),
  ];

  const fakeMatchModel = {
    find() {
      return {
        sort() {
          return { lean: async () => [fakeMatch] };
        },
      };
    },
    findById(id) {
      const doc = id === 'demo' ? fakeMatch : null;
      return {
        lean: async () => doc,
        select: () => ({ lean: async () => doc }),
      };
    },
  };

  const fakeBallModel = {
    find(filter) {
      const list = fakeBalls.filter((b) => {
        if (b.matchId !== filter.matchId) return false;
        if (filter.cycle !== undefined && b.cycle !== filter.cycle) return false;
        if (filter.seq?.$gt !== undefined && b.seq <= filter.seq.$gt) return false;
        return true;
      });
      return {
        sort() {
          return { lean: async () => list };
        },
      };
    },
  };

  const fakeSimulator = {
    async bowlNextBall(custom) {
      const runsBat = Number(custom?.runs ?? 4);
      const ball = makeBall({ seq: 3, runsBat, totalRuns: runsBat, displayOver: '0.3' });
      return { ball, match: computeMatchSnapshot(fakeMatch, [...fakeBalls, ball]) };
    },
    async setPaused(paused) {
      return computeMatchSnapshot({ ...fakeMatch, paused }, fakeBalls);
    },
    async resetCycle() {
      return computeMatchSnapshot({ ...fakeMatch, cycle: 2 }, []);
    },
  };

  before(async () => {
    fanToken = signToken({ id: 'u1', email: 'fan@test.com', name: 'Fan', role: 'fan' });
    adminToken = signToken({ id: 'u2', email: 'admin@test.com', name: 'Admin', role: 'admin' });
    const app = createApp({
      MatchModel: fakeMatchModel,
      BallModel: fakeBallModel,
      InningsSummaryModel: {
        find: () => ({ sort: () => ({ lean: async () => [] }) }),
      },
      getSimulator: () => fakeSimulator,
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('returns matches list and single match snapshot', async () => {
    const res1 = await fetch(`${baseUrl}/api/matches`);
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.matches.length, 1);
    assert.equal(body1.matches[0].score.runs, 7);

    const res2 = await fetch(`${baseUrl}/api/matches/demo`);
    assert.equal(res2.status, 200);
    const body2 = await res2.json();
    assert.equal(body2.match.score.overs, '0.2');

    const res404 = await fetch(`${baseUrl}/api/matches/missing`);
    assert.equal(res404.status, 404);
  });

  it('returns balls strictly after since=seq and validates since', async () => {
    const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.balls.length, 1);
    assert.equal(body.balls[0].seq, 2);

    const bad = await fetch(`${baseUrl}/api/matches/demo/balls?since=-5`);
    assert.equal(bad.status, 400);
  });

  it('enforces admin role on POST /api/matches/:id/simulate', async () => {
    const unauth = await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const fanRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}` },
    });
    assert.equal(fanRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ runs: 6 }),
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.ball.runsBat, 6);
  });
});
