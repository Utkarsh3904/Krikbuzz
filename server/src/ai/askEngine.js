import { computeMatchSnapshot } from '../cricket/engine.js';
import { generateGeminiText } from './geminiClient.js';

const OUT_OF_SCOPE_RE =
  /\b(weather|rain|forecast|pitch report|temperature|humidity|umpire|referee|stadium capacity|ticket|tickets|bet|betting|odds|fantasy|dream11|injury|injured|salary|net worth|age|birthday|wife|career stats|ipl|world cup|2011|2019|2023|next match|schedule|ball speed|kmph|mph|wagon wheel|drs|hawk-eye)\b/i;

function buildFacts(match, cycleBalls, summaries = []) {
  const snapshot = computeMatchSnapshot(match, cycleBalls);
  const allBatters = [
    ...snapshot.innings[1].batters.map((b) => ({ ...b, innings: 1, team: match.teamA })),
    ...snapshot.innings[2].batters.map((b) => ({ ...b, innings: 2, team: match.teamB })),
  ];
  const allBowlers = [
    ...snapshot.innings[1].bowlers.map((b) => ({ ...b, innings: 1, team: match.teamB })),
    ...snapshot.innings[2].bowlers.map((b) => ({ ...b, innings: 2, team: match.teamA })),
  ];

  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
  const topWicketTaker =
    [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

  const activeInnings = snapshot.innings[snapshot.currentInnings];
  const lastBall = snapshot.recentBalls[snapshot.recentBalls.length - 1] || null;

  return {
    matchId: snapshot.id,
    title: snapshot.title,
    format: snapshot.format,
    maxOvers: snapshot.maxOvers,
    status: snapshot.status,
    cycle: snapshot.cycle,
    currentInnings: snapshot.currentInnings,
    battingTeam: snapshot.battingTeam,
    bowlingTeam: snapshot.bowlingTeam,
    tossInfo: snapshot.tossInfo,
    target: snapshot.target,
    result: snapshot.result,
    score: snapshot.score,
    striker: activeInnings.striker,
    nonStriker: activeInnings.nonStriker,
    currentBowler: activeInnings.currentBowler,
    partnership: activeInnings.partnership,
    extras: activeInnings.extras,
    fallOfWickets: activeInnings.fallOfWickets,
    topScorer,
    topWicketTaker,
    innings1: {
      team: match.teamA,
      runs: snapshot.innings[1].runs,
      wickets: snapshot.innings[1].wickets,
      overs: snapshot.innings[1].overs,
      runRate: snapshot.innings[1].runRate,
      extras: snapshot.innings[1].extras,
      batters: snapshot.innings[1].batters,
      bowlers: snapshot.innings[1].bowlers,
    },
    innings2: {
      team: match.teamB,
      runs: snapshot.innings[2].runs,
      wickets: snapshot.innings[2].wickets,
      overs: snapshot.innings[2].overs,
      runRate: snapshot.innings[2].runRate,
      extras: snapshot.innings[2].extras,
      batters: snapshot.innings[2].batters,
      bowlers: snapshot.innings[2].bowlers,
    },
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          over: lastBall.displayOver,
          batter: lastBall.batter,
          bowler: lastBall.bowler,
          totalRuns: lastBall.totalRuns,
          eventTag: lastBall.eventTag,
          commentary: lastBall.commentary,
        }
      : null,
    summaries,
  };
}

/**
 * Answers common stat questions directly from DB-derived facts without calling Gemini.
 */
function tryAnswerFromDb(question, facts) {
  const q = question.toLowerCase();

  if (/\b(top scorer|highest scorer|most runs|leading run)\b/.test(q)) {
    if (!facts.topScorer || (facts.topScorer.runs === 0 && facts.topScorer.balls === 0)) {
      return 'No runs have been scored yet in this match cycle.';
    }
    const b = facts.topScorer;
    return `${b.name} (${b.team}) is the top scorer with ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate}).`;
  }

  if (/\b(top wicket|most wickets|leading wicket|best bowler)\b/.test(q)) {
    if (!facts.topWicketTaker || facts.topWicketTaker.wickets === 0) {
      return 'No wickets have fallen yet in this match cycle.';
    }
    const bw = facts.topWicketTaker;
    return `${bw.name} (${bw.team}) leads the bowling with ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runs} runs in ${bw.overs} overs (econ ${bw.economy}).`;
  }

  if (/\b(current score|what is the score|scorecard|how many runs)\b/.test(q)) {
    const targetPart = facts.target ? ` chasing target ${facts.target}` : '';
    return `${facts.battingTeam} are ${facts.score.runs}/${facts.score.wickets} in ${facts.score.overs} overs (CRR ${facts.score.runRate})${targetPart}.`;
  }

  if (/\b(required run rate|rrr|target|need to win)\b/.test(q)) {
    if (!facts.target) {
      return `${facts.battingTeam} are batting first in Innings 1 (${facts.score.runs}/${facts.score.wickets} in ${facts.score.overs} overs), so no target is set yet.`;
    }
    const needed = Math.max(0, facts.target - facts.score.runs);
    return `${facts.battingTeam} need ${needed} more runs from the remaining overs to reach target ${facts.target} (RRR ${facts.score.requiredRunRate ?? 0}).`;
  }

  if (/\b(run rate|crr)\b/.test(q)) {
    return `${facts.battingTeam}'s current run rate is ${facts.score.runRate} (${facts.score.runs}/${facts.score.wickets} in ${facts.score.overs} overs).`;
  }

  if (/\b(who is batting|current batters|striker|non.?striker|partnership)\b/.test(q)) {
    return `${facts.striker} and ${facts.nonStriker} are at the crease for ${facts.battingTeam}, with a current partnership of ${facts.partnership.runs} runs off ${facts.partnership.balls} balls.`;
  }

  if (/\b(who is bowling|current bowler)\b/.test(q)) {
    return `${facts.currentBowler} is currently bowling for ${facts.bowlingTeam}.`;
  }

  if (/\b(extras|wides|no.?balls|byes)\b/.test(q)) {
    const ex = facts.extras;
    return `${facts.bowlingTeam} have conceded ${ex.total} extras in the current innings (${ex.wides} wides, ${ex.noballs} no-balls, ${ex.byes} byes, ${ex.legbyes} leg-byes).`;
  }

  if (/\b(sixes|fours|boundaries)\b/.test(q)) {
    const batters = [...facts.innings1.batters, ...facts.innings2.batters];
    const fours = batters.reduce((s, b) => s + b.fours, 0);
    const sixes = batters.reduce((s, b) => s + b.sixes, 0);
    return `There have been ${fours} fours and ${sixes} sixes hit so far in this match cycle.`;
  }

  if (/\b(fall of wickets|who is out|dismissed|wickets fallen)\b/.test(q)) {
    if (facts.fallOfWickets.length === 0) {
      return `No wickets have fallen yet in ${facts.battingTeam}'s innings.`;
    }
    const list = facts.fallOfWickets
      .map((f) => `${f.wicket}-${f.runs} (${f.batter}, ${f.over} ov)`)
      .join(', ');
    return `Fall of wickets for ${facts.battingTeam}: ${list}.`;
  }

  if (/\b(last ball|previous ball|what just happened)\b/.test(q)) {
    if (!facts.lastBall) {
      return 'No deliveries have been bowled yet in this match cycle.';
    }
    return `Last ball (${facts.lastBall.over} ov): ${facts.lastBall.commentary}`;
  }

  return null;
}

/**
 * Verifies every numeric token in an LLM answer exists in the serialized facts JSON
 * so invented numbers never slip through to the user.
 */
export function verifyNumbersAgainstFacts(answer, facts) {
  const factsString = JSON.stringify(facts);
  const allowedNumbers = new Set(factsString.match(/\d+(?:\.\d+)?/g) || []);
  // Also allow integer equivalents of decimals like "6.0" -> "6" and standard cricket constants
  for (const num of [...allowedNumbers]) {
    if (num.includes('.')) {
      const [whole] = num.split('.');
      allowedNumbers.add(whole);
    }
  }
  allowedNumbers.add('1');
  allowedNumbers.add('2');
  allowedNumbers.add('6');
  allowedNumbers.add('10');

  const answerNumbers = answer.match(/\d+(?:\.\d+)?/g) || [];
  return answerNumbers.every((num) => allowedNumbers.has(num));
}

/**
 * Answers a fan's question using DB code first, then Gemini strictly grounded
 * in stored match facts with refusal & number-verification guardrails.
 */
export async function answerMatchQuestion({
  question,
  match,
  cycleBalls,
  summaries = [],
  llmCall = generateGeminiText,
}) {
  const facts = buildFacts(match, cycleBalls, summaries);

  if (OUT_OF_SCOPE_RE.test(question)) {
    return {
      answer:
        'I can only answer questions about the stored live match data (scores, overs, batters, bowlers, extras, and wickets). I do not have data on off-field, external, or untracked metrics.',
      grounded: true,
      refused: true,
      source: 'guardrail',
    };
  }

  const dbAnswer = tryAnswerFromDb(question, facts);
  if (dbAnswer) {
    return {
      answer: dbAnswer,
      grounded: true,
      refused: false,
      source: 'db',
    };
  }

  const aiResult = await llmCall({
    feature: 'ask',
    systemPrompt: [
      'You are Krikbuzz Match Assistant. Answer ONLY using the provided MATCH_DATA JSON.',
      'Copy all numbers verbatim from MATCH_DATA. Never calculate, guess, or invent any number or fact.',
      'If MATCH_DATA does not contain the answer, respond with: "REFUSE: Stored match data does not have that information."',
      'Keep the answer concise (1-3 sentences).',
    ].join(' '),
    userPrompt: `MATCH_DATA:\n${JSON.stringify(facts)}\n\nQUESTION: ${question}`,
    temperature: 0,
    maxOutputTokens: 200,
    timeoutMs: 4000,
  });

  if (aiResult.ok) {
    const text = aiResult.text.trim();
    if (/^REFUSE\s*:/i.test(text)) {
      return {
        answer: text.replace(/^REFUSE\s*:\s*/i, '').trim(),
        grounded: true,
        refused: true,
        source: 'gemini',
      };
    }

    if (verifyNumbersAgainstFacts(text, facts)) {
      return {
        answer: text,
        grounded: true,
        refused: false,
        source: 'gemini',
      };
    }
  }

  return {
    answer: `${facts.battingTeam} are ${facts.score.runs}/${facts.score.wickets} in ${facts.score.overs} overs (CRR ${facts.score.runRate}). Ask about the score, top scorer, top wicket-taker, batters, bowler, extras, or fall of wickets for exact stats.`,
    grounded: true,
    refused: false,
    source: 'fallback',
  };
}
