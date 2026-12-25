import { InningsSummary } from '../models/index.js';
import { buildInningsState } from '../cricket/engine.js';
import { generateGeminiText } from './geminiClient.js';

function buildTemplateSummary(battingTeam, state) {
  const topBatter = [...state.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...state.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  const headline = `${battingTeam} posted ${state.runs}/${state.wickets} in ${state.overs} overs (RR ${state.runRate})`;
  const highlights = [
    topBatter
      ? `${topBatter.name} led the batting with ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6).`
      : `${battingTeam} scored ${state.runs} runs at ${state.runRate} per over.`,
    topBowler
      ? `${topBowler.name} topped the bowling with ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs.`
      : `Bowling side conceded ${state.extras.total} extras.`,
    `Innings totals included ${state.extras.total} extras (${state.extras.wides} wd, ${state.extras.noballs} nb) and ${state.wickets} wickets.`,
  ];

  return { headline, highlights, source: 'template' };
}

/**
 * Generates and persists a 3-highlight innings summary when an innings ends.
 */
export async function generateInningsSummary({
  matchId,
  cycle,
  innings,
  battingTeam,
  balls,
  maxOvers = 10,
  InningsSummaryModel = InningsSummary,
  llmCall = generateGeminiText,
}) {
  const existing = await InningsSummaryModel.findOne({ matchId, cycle, innings }).lean();
  if (existing) return existing;

  const state = buildInningsState(balls, { maxOvers });
  const fallback = buildTemplateSummary(battingTeam, state);

  const facts = {
    battingTeam,
    innings,
    score: `${state.runs}/${state.wickets}`,
    overs: state.overs,
    runRate: state.runRate,
    extras: state.extras,
    topBatters: [...state.batters].sort((a, b) => b.runs - a.runs).slice(0, 3),
    topBowlers: [...state.bowlers]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 3),
  };

  let headline = fallback.headline;
  let highlights = fallback.highlights;
  let source = 'template';

  const aiResult = await llmCall({
    feature: 'summary',
    systemPrompt:
      'Summarize the cricket innings strictly from the JSON stats. Return ONLY JSON: {"headline": "...", "highlights": ["...", "...", "..."]}. Use exact numbers from the JSON.',
    userPrompt: JSON.stringify(facts),
    temperature: 0.3,
    maxOutputTokens: 280,
    timeoutMs: 4000,
  });

  if (aiResult.ok) {
    try {
      const cleaned = aiResult.text
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (
        typeof parsed?.headline === 'string' &&
        Array.isArray(parsed?.highlights) &&
        parsed.highlights.length === 3 &&
        parsed.highlights.every((h) => typeof h === 'string' && h.trim())
      ) {
        headline = parsed.headline.trim();
        highlights = parsed.highlights.map((h) => h.trim());
        source = 'gemini';
      }
    } catch {
      // Keep template summary on malformed JSON
    }
  }

  try {
    const doc = await InningsSummaryModel.create({
      matchId,
      cycle,
      innings,
      battingTeam,
      headline,
      highlights,
      stats: {
        runs: state.runs,
        wickets: state.wickets,
        overs: state.overs,
        runRate: state.runRate,
      },
      source,
    });
    return doc.toObject ? doc.toObject() : doc;
  } catch (err) {
    if (err?.code === 11000) {
      return InningsSummaryModel.findOne({ matchId, cycle, innings }).lean();
    }
    throw err;
  }
}
