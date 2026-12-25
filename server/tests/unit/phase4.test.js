import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import {
  getBucketForRuns,
  calculatePredictionPoints,
  scoreCompletedOver,
} from '../../src/cricket/predictions.js';
import { signToken } from '../../src/auth/jwt.js';
import { createApp } from '../../src/app.js';

describe('Phase 4: Prediction buckets & crash-safe scoring', () => {
  it('maps runs to buckets and calculates 10/3/0 points accurately', () => {
    assert.equal(getBucketForRuns(0), '0-5');
    assert.equal(getBucketForRuns(5), '0-5');
    assert.equal(getBucketForRuns(6), '6-10');
    assert.equal(getBucketForRuns(10), '6-10');
    assert.equal(getBucketForRuns(11), '11+');

    assert.equal(calculatePredictionPoints('6-10', '6-10'), 10);
    assert.equal(calculatePredictionPoints('0-5', '6-10'), 3);
    assert.equal(calculatePredictionPoints('11+', '6-10'), 3);
    assert.equal(calculatePredictionPoints('0-5', '11+'), 0);
    assert.equal(calculatePredictionPoints('11+', '0-5'), 0);
  });

  it('updates pending predictions FIRST and inserts ScoredOver LAST so retries never double-score', async () => {
    const callOrder = [];
    const predictions = [
      {
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        over: 2,
        userId: 'u1',
        bucket: '6-10',
        status: 'pending',
        pointsAwarded: 0,
      },
      {
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        over: 2,
        userId: 'u2',
        bucket: '0-5',
        status: 'pending',
        pointsAwarded: 0,
      },
    ];
    let scoredLedger = null;
    let simulateCrashOnLedger = true;

    const fakePredictionModel = {
      async updateMany(filter, update) {
        callOrder.push(`updateMany:${filter.bucket}`);
        let modifiedCount = 0;
        for (const p of predictions) {
          if (
            p.matchId === filter.matchId &&
            p.cycle === filter.cycle &&
            p.innings === filter.innings &&
            p.over === filter.over &&
            p.status === filter.status &&
            p.bucket === filter.bucket
          ) {
            Object.assign(p, update.$set);
            modifiedCount += 1;
          }
        }
        return { modifiedCount };
      },
    };

    const fakeScoredOverModel = {
      findOne() {
        return { lean: async () => scoredLedger };
      },
      async create(doc) {
        callOrder.push('scoredOver.create');
        if (simulateCrashOnLedger) {
          throw new Error('Simulated crash before ledger write');
        }
        scoredLedger = doc;
        return doc;
      },
    };

    // Attempt 1 crashes right after predictions are updated, before ScoredOver is written
    await assert.rejects(
      () =>
        scoreCompletedOver({
          matchId: 'demo',
          cycle: 1,
          innings: 1,
          over: 2,
          actualRuns: 8,
          PredictionModel: fakePredictionModel,
          ScoredOverModel: fakeScoredOverModel,
        }),
      /Simulated crash/
    );

    assert.equal(callOrder[0], 'updateMany:0-5');
    assert.equal(callOrder[3], 'scoredOver.create');
    assert.equal(predictions[0].pointsAwarded, 10);
    assert.equal(predictions[1].pointsAwarded, 3);

    // Retry succeeds, touches 0 pending rows, and writes ScoredOver
    simulateCrashOnLedger = false;
    const retryResult = await scoreCompletedOver({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 2,
      actualRuns: 8,
      PredictionModel: fakePredictionModel,
      ScoredOverModel: fakeScoredOverModel,
    });
    assert.equal(retryResult.alreadyScored, false);
    assert.equal(retryResult.updatedCount, 0);
    assert.equal(predictions[0].pointsAwarded, 10);

    // Third call hits ledger and skips cleanly
    const thirdResult = await scoreCompletedOver({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 2,
      actualRuns: 8,
      PredictionModel: fakePredictionModel,
      ScoredOverModel: fakeScoredOverModel,
    });
    assert.equal(thirdResult.alreadyScored, true);
  });
});

describe('Phase 4: Predictions & Leaderboard HTTP contract', () => {
  let server;
  let baseUrl;
  let fanToken;

  const matchState = {
    _id: 'demo',
    openPrediction: { cycle: 1, innings: 1, over: 2, locked: false },
  };
  const storedPredictions = [];

  const fakeMatchModel = {
    findById(id) {
      const doc = id === 'demo' ? matchState : null;
      return {
        lean: async () => doc,
        select: () => ({ lean: async () => doc }),
      };
    },
  };

  const fakePredictionModel = {
    async create(doc) {
      const dup = storedPredictions.find(
        (p) =>
          p.matchId === doc.matchId &&
          p.cycle === doc.cycle &&
          p.userId === doc.userId &&
          p.innings === doc.innings &&
          p.over === doc.over
      );
      if (dup) {
        const err = new Error('Duplicate');
        err.code = 11000;
        throw err;
      }
      const saved = { _id: `pred-${storedPredictions.length + 1}`, ...doc, createdAt: new Date() };
      storedPredictions.push(saved);
      return saved;
    },
    find(filter) {
      const list = storedPredictions.filter(
        (p) => p.matchId === filter.matchId && p.userId === filter.userId
      );
      return {
        sort: () => ({
          limit: () => ({ lean: async () => list }),
        }),
      };
    },
    async aggregate() {
      return [
        {
          _id: 'u1',
          name: 'Virat Fan',
          points: 13,
          exactHits: 1,
          adjacentHits: 1,
          predictionsScored: 2,
        },
      ];
    },
  };

  before(async () => {
    fanToken = signToken({ id: 'u1', email: 'fan@test.com', name: 'Virat Fan', role: 'fan' });
    const app = createApp({
      MatchModel: fakeMatchModel,
      PredictionModel: fakePredictionModel,
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('requires auth, validates bucket, enforces next-open-over and prevents duplicates', async () => {
    const unauth = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(unauth.status, 401);

    const badBucket = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '100+' }),
    });
    assert.equal(badBucket.status, 400);

    // Rejects future over that is not the next open over
    const wrongOver = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 5, bucket: '6-10' }),
    });
    assert.equal(wrongOver.status, 409);

    // Succeeds for exact next open over
    const ok = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(ok.status, 201);

    // Rejects duplicate in the same cycle
    const dup = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    assert.equal(dup.status, 409);

    // Rejects when match.openPrediction.locked is true
    matchState.openPrediction.locked = true;
    const locked = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    assert.equal(locked.status, 409);
  });

  it('returns user predictions and ranked leaderboard', async () => {
    const me = await fetch(`${baseUrl}/api/matches/demo/predictions/me`, {
      headers: { authorization: `Bearer ${fanToken}` },
    });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.predictions.length, 1);

    const lb = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lb.status, 200);
    const lbBody = await lb.json();
    assert.equal(lbBody.leaderboard[0].rank, 1);
    assert.equal(lbBody.leaderboard[0].points, 13);
  });
});
