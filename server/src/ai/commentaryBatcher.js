import { Ball } from '../models/index.js';
import { generateGeminiText } from './geminiClient.js';

const MAX_BATCH_SIZE = 6;

function parseCommentaryJson(rawText) {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed : [];
}

/**
 * Queues live balls and generates Gemini commentary in batches of up to 6 balls,
 * ONLY when viewers are connected. Never blocks live ball delivery.
 */
export function createCommentaryBatcher({
  eventBus,
  getViewerCount = () => 0,
  BallModel = Ball,
  llmCall = generateGeminiText,
  flushDelayMs = 1500,
} = {}) {
  const queues = new Map();
  const timers = new Map();

  async function flushMatch(matchId) {
    const timer = timers.get(matchId);
    if (timer) {
      clearTimeout(timer);
      timers.delete(matchId);
    }

    const queue = queues.get(matchId);
    if (!queue || queue.length === 0) return;

    const batch = queue.splice(0, MAX_BATCH_SIZE);
    if (queue.length > 0) {
      scheduleFlush(matchId);
    }

    // Only call Gemini while at least one viewer is connected; template already exists on the ball
    if (getViewerCount(matchId) <= 0) {
      return;
    }

    const compactBalls = batch.map((b) => ({
      seq: b.seq,
      over: b.displayOver,
      batter: b.batter,
      bowler: b.bowler,
      runsBat: b.runsBat,
      extrasType: b.extrasType,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      score: `${b.scoreSnapshot?.runs ?? 0}/${b.scoreSnapshot?.wickets ?? 0}`,
    }));

    const aiResult = await llmCall({
      feature: 'commentary',
      systemPrompt:
        'You are a crisp cricket commentator. For each ball JSON, write ONE short punchy commentary line using ONLY the given ball data (never invent stats or prior balls). Return ONLY a JSON array: [{"seq": number, "commentary": "..."}].',
      userPrompt: JSON.stringify(compactBalls),
      temperature: 0.4,
      maxOutputTokens: 350,
      timeoutMs: 4000,
    });

    if (!aiResult.ok) return;

    try {
      const items = parseCommentaryJson(aiResult.text);
      const validSeqs = new Set(batch.map((b) => b.seq));

      for (const item of items) {
        const seq = Number(item?.seq);
        const line = typeof item?.commentary === 'string' ? item.commentary.trim() : '';
        if (!validSeqs.has(seq) || !line) continue;

        await BallModel.updateOne(
          { matchId, seq },
          { $set: { commentary: line, commentarySource: 'gemini' } }
        );

        if (eventBus) {
          await eventBus.publish(matchId, {
            type: 'commentary',
            matchId,
            seq,
            commentary: line,
            source: 'gemini',
          });
        }
      }
    } catch {
      // Malformed LLM JSON: keep existing deterministic template commentary silently
    }
  }

  function scheduleFlush(matchId) {
    if (timers.has(matchId)) return;
    const timer = setTimeout(() => {
      flushMatch(matchId).catch(() => {});
    }, flushDelayMs);
    timers.set(matchId, timer);
  }

  function enqueueBall(ball) {
    if (!ball?.matchId) return;
    if (getViewerCount(ball.matchId) <= 0) return;

    if (!queues.has(ball.matchId)) {
      queues.set(ball.matchId, []);
    }
    const queue = queues.get(ball.matchId);
    queue.push(ball);

    if (queue.length >= MAX_BATCH_SIZE) {
      flushMatch(ball.matchId).catch(() => {});
    } else {
      scheduleFlush(ball.matchId);
    }
  }

  function stop() {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
    queues.clear();
  }

  return {
    enqueueBall,
    flushMatch,
    stop,
  };
}
