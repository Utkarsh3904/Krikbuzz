import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createApp } from '../../src/app.js';
import { signToken } from '../../src/auth/jwt.js';

describe('Security & Validation Audit Regression Tests', () => {
  let server;
  let baseUrl;
  let fanToken;
  let adminToken;

  const fakeMatch = {
    _id: 'demo',
    title: 'India vs Australia',
    teamA: 'India',
    teamB: 'Australia',
    shortA: 'IND',
    shortB: 'AUS',
    rosterA: ['R. Sharma', 'Y. Jaiswal'],
    rosterB: ['T. Head', 'M. Starc'],
    format: 'T10',
    maxOvers: 10,
    status: 'live',
    cycle: 1,
    currentInnings: 1,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    target: null,
    latestSeq: 0,
    openPrediction: { cycle: 1, innings: 1, over: 1, locked: false },
  };

  before(async () => {
    fanToken = signToken({ id: 'u-sec-1', email: 'fan@sec.test', name: 'Fan', role: 'fan' });
    adminToken = signToken({
      id: 'u-sec-2',
      email: 'admin@sec.test',
      name: 'Admin',
      role: 'admin',
    });
    const app = createApp({
      MatchModel: {
        findById: (id) => ({
          lean: async () => (id === 'demo' ? fakeMatch : null),
          select: () => ({ lean: async () => (id === 'demo' ? fakeMatch : null) }),
        }),
      },
      BallModel: { find: () => ({ sort: () => ({ lean: async () => [] }) }) },
      InningsSummaryModel: { find: () => ({ sort: () => ({ lean: async () => [] }) }) },
      getSimulator: () => ({
        bowlNextBall: async () => ({ ball: {}, match: fakeMatch }),
      }),
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('sets security headers and omits x-powered-by', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('referrer-policy'));
  });

  it('blocks NoSQL operator objects on auth, chat, and ask inputs with 400', async () => {
    const loginInj = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: { $ne: '' }, password: { $ne: '' } }),
    });
    assert.equal(loginInj.status, 400);

    const askInj = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ question: { $gt: '' } }),
    });
    assert.equal(askInj.status, 400);

    const chatInj = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text: { $ne: '' } }),
    });
    assert.equal(chatInj.status, 400);
  });

  it('rejects oversized >1mb JSON bodies with 413', async () => {
    const huge = 'a'.repeat(1_200_000);
    const res = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ question: huge }),
    });
    assert.equal(res.status, 413);
  });

  it('validates custom ball payloads on admin POST /simulate', async () => {
    const badRuns = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ runs: 99 }),
    });
    assert.equal(badRuns.status, 400);

    const badExtras = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ runs: 1, extrasType: 'bogus' }),
    });
    assert.equal(badExtras.status, 400);
  });
});
