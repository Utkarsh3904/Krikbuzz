import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { generateGeminiText, resetGeminiCooldowns } from '../../src/ai/geminiClient.js';
import { moderateChatMessage } from '../../src/ai/moderation.js';
import { createCommentaryBatcher } from '../../src/ai/commentaryBatcher.js';
import { answerMatchQuestion, verifyNumbersAgainstFacts } from '../../src/ai/askEngine.js';
import { generateInningsSummary } from '../../src/ai/inningsSummary.js';
import { createEventBus } from '../../src/realtime/eventBus.js';
import { signToken } from '../../src/auth/jwt.js';
import { createApp } from '../../src/app.js';

describe('Phase 5: Gemini quota isolation & moderation', () => {
  it('isolates 429 quota cooldown to commentary without blocking ask or moderation', async () => {
    resetGeminiCooldowns();
    const { config } = await import('../../src/config.js');
    const prevKey = config.gemini.apiKey;
    config.gemini.apiKey = 'test-key';

    try {
      const mockFetch = async (_url, init) => {
        const body = JSON.parse(init.body);
        const prompt = body.contents[0].parts[0].text;
        if (prompt.includes('ball-batch')) {
          return { status: 429, ok: false, json: async () => ({}) };
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'ALLOW' }] } }],
          }),
        };
      };

      const commRes = await generateGeminiText({
        feature: 'commentary',
        userPrompt: 'ball-batch',
        fetchImpl: mockFetch,
      });
      assert.equal(commRes.ok, false);
      assert.equal(commRes.reason, 'quota_exceeded');

      // Commentary is now in cooldown, but moderation & ask still succeed!
      const modRes = await generateGeminiText({
        feature: 'moderation',
        userPrompt: 'Great shot!',
        fetchImpl: mockFetch,
      });
      assert.equal(modRes.ok, true);
      assert.equal(modRes.text, 'ALLOW');
    } finally {
      config.gemini.apiKey = prevKey;
      resetGeminiCooldowns();
    }
  });

  it('blocks profanity/leetspeak instantly in Layer 1 and passes clean banter', async () => {
    const blocked = await moderateChatMessage('you are f u c k i n g useless', {
      llmCall: async () => ({ ok: true, text: 'ALLOW' }),
    });
    assert.equal(blocked.allowed, false);

    const leetspeak = await moderateChatMessage('what a sh1t call', {
      llmCall: async () => ({ ok: true, text: 'ALLOW' }),
    });
    assert.equal(leetspeak.allowed, false);

    const clean = await moderateChatMessage('What a six by Kohli!!', {
      llmCall: async () => ({ ok: true, text: 'ALLOW' }),
    });
    assert.equal(clean.allowed, true);
  });
});

describe('Phase 5: Batched commentary & Innings summary', () => {
  it('batches up to 6 balls only when viewers > 0, and skips LLM when 0 viewers', async () => {
    const eventBus = createEventBus();
    const published = [];
    eventBus.subscribe('demo', (e) => published.push(e));

    let llmCalls = 0;
    const updatedBalls = [];
    let viewers = 0;

    const batcher = createCommentaryBatcher({
      eventBus,
      getViewerCount: () => viewers,
      BallModel: {
        async updateOne(filter, update) {
          updatedBalls.push({ seq: filter.seq, ...update.$set });
        },
      },
      llmCall: async ({ userPrompt }) => {
        llmCalls += 1;
        const items = JSON.parse(userPrompt);
        return {
          ok: true,
          text: JSON.stringify(
            items.map((b) => ({ seq: b.seq, commentary: `AI line for seq ${b.seq}` }))
          ),
        };
      },
      flushDelayMs: 20,
    });

    // 0 viewers -> no LLM call
    batcher.enqueueBall({ matchId: 'demo', seq: 1, displayOver: '0.1', batter: 'A', bowler: 'B' });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(llmCalls, 0);

    // 2 viewers + 6 balls -> 1 batched Gemini call
    viewers = 2;
    for (let seq = 2; seq <= 7; seq++) {
      batcher.enqueueBall({
        matchId: 'demo',
        seq,
        displayOver: `0.${seq}`,
        batter: 'A',
        bowler: 'B',
      });
    }
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(llmCalls, 1);
    assert.equal(updatedBalls.length, 6);
    assert.equal(published.length, 6);
    assert.equal(published[0].type, 'commentary');

    batcher.stop();
    await eventBus.close();
  });

  it('generates 3 grounded highlights on innings end', async () => {
    let saved = null;
    const summary = await generateInningsSummary({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      battingTeam: 'India',
      balls: [
        {
          seq: 1,
          innings: 1,
          over: 1,
          displayOver: '0.1',
          batter: 'R. Sharma',
          nonStriker: 'Y. Jaiswal',
          bowler: 'M. Starc',
          runsBat: 6,
          extrasType: null,
          extrasRuns: 0,
          totalRuns: 6,
          isLegal: true,
          isWicket: false,
        },
      ],
      InningsSummaryModel: {
        findOne: () => ({ lean: async () => saved }),
        create: async (doc) => {
          saved = doc;
          return doc;
        },
      },
      llmCall: async () => ({ ok: false, text: '' }),
    });

    assert.equal(summary.highlights.length, 3);
    assert.ok(summary.headline.includes('6/0'));
  });
});

describe('Phase 5: Ask the Match DB-first & Guardrails', () => {
  const match = {
    _id: 'demo',
    title: 'India vs Australia',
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
  };
  const cycleBalls = [
    {
      seq: 1,
      innings: 1,
      over: 1,
      displayOver: '0.1',
      batter: 'R. Sharma',
      nonStriker: 'Y. Jaiswal',
      bowler: 'M. Starc',
      runsBat: 6,
      extrasType: null,
      extrasRuns: 0,
      totalRuns: 6,
      isLegal: true,
      isWicket: false,
      eventTag: '6',
      commentary: 'SIX!',
    },
    {
      seq: 2,
      innings: 1,
      over: 1,
      displayOver: '0.2',
      batter: 'R. Sharma',
      nonStriker: 'Y. Jaiswal',
      bowler: 'M. Starc',
      runsBat: 0,
      extrasType: null,
      extrasRuns: 0,
      totalRuns: 0,
      isLegal: true,
      isWicket: true,
      wicketType: 'bowled',
      dismissedBatter: 'R. Sharma',
      eventTag: 'W',
      commentary: 'OUT!',
    },
  ];

  it('answers top scorer from DB code without calling Gemini and refuses out-of-scope questions', async () => {
    let llmCalled = false;
    const topRes = await answerMatchQuestion({
      question: 'Who is the top scorer?',
      match,
      cycleBalls,
      llmCall: async () => {
        llmCalled = true;
        return { ok: true, text: '' };
      },
    });
    assert.equal(llmCalled, false);
    assert.equal(topRes.source, 'db');
    assert.ok(topRes.answer.includes('R. Sharma'));
    assert.ok(topRes.answer.includes('6 runs'));

    const voiceTopScorer = await answerMatchQuestion({
      question: 'what is the highest score of the batsman',
      match,
      cycleBalls,
      llmCall: async () => ({ ok: false, text: '' }),
    });
    assert.equal(voiceTopScorer.source, 'db');
    assert.ok(voiceTopScorer.answer.includes('R. Sharma'));

    const voiceTopBowler = await answerMatchQuestion({
      question: 'who is the highest Wicket taker bowler',
      match,
      cycleBalls,
      llmCall: async () => ({ ok: false, text: '' }),
    });
    assert.equal(voiceTopBowler.source, 'db');
    assert.ok(voiceTopBowler.answer.includes('M. Starc'));

    const refusedRes = await answerMatchQuestion({
      question: 'What is the weather forecast and ball speed?',
      match,
      cycleBalls,
      llmCall: async () => {
        llmCalled = true;
        return { ok: true, text: '' };
      },
    });
    assert.equal(llmCalled, false);
    assert.equal(refusedRes.refused, true);
  });

  it('rejects hallucinated LLM numbers via verifyNumbersAgainstFacts', () => {
    assert.equal(verifyNumbersAgainstFacts('India scored 6 runs', { score: { runs: 6 } }), true);
    assert.equal(verifyNumbersAgainstFacts('India scored 245 runs', { score: { runs: 6 } }), false);
  });
});

describe('Phase 5: Chat & Ask HTTP contract', () => {
  let server;
  let baseUrl;
  let fanToken;
  const chatStore = [];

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
    fanToken = signToken({ id: 'u-chat-1', email: 'fan@test.com', name: 'Fan', role: 'fan' });
    const app = createApp({
      MatchModel: {
        findById: (id) => ({
          lean: async () => (id === 'demo' ? fakeMatch : null),
          select: () => ({ lean: async () => (id === 'demo' ? fakeMatch : null) }),
        }),
      },
      BallModel: {
        find: () => ({ sort: () => ({ lean: async () => [] }) }),
      },
      InningsSummaryModel: {
        find: () => ({ sort: () => ({ lean: async () => [] }) }),
      },
      ChatMessageModel: {
        find: () => ({
          sort: () => ({ limit: () => ({ lean: async () => [...chatStore].reverse() }) }),
        }),
        create: async (doc) => {
          const saved = { _id: `m-${chatStore.length + 1}`, ...doc, createdAt: new Date() };
          chatStore.push(saved);
          return saved;
        },
      },
      moderateFn: async (text) =>
        text.includes('abuse')
          ? { allowed: false, reason: 'Abusive content' }
          : { allowed: true, reason: null },
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('requires Bearer auth on POST /ask and returns grounded answer', async () => {
    const unauth = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What is the current score?' }),
    });
    assert.equal(unauth.status, 401);

    const ok = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ question: 'What is the current score?' }),
    });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.ok(body.answer.includes('0/0'));
  });

  it('returns 422 on abusive chat and 429 after 5 messages in 10s', async () => {
    const bad = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'this is pure abuse' }),
    });
    assert.equal(bad.status, 422);

    for (let i = 1; i <= 4; i++) {
      const res = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${fanToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ text: `Go India! #${i}` }),
      });
      assert.equal(res.status, 201);
    }

    // 6th attempt within 10s (1 blocked 422 + 4 saved = 5 hits) -> 429 rate limit
    const limited = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${fanToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'Message 6' }),
    });
    assert.equal(limited.status, 429);
  });
});
