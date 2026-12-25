import { generateGeminiText } from './geminiClient.js';

// Clear abuse, slurs, harassment, and threats (matched on normalized text)
const BLOCKED_PATTERNS = [
  /\b(fuck|fucking|motherfucker|shit|bitch|asshole|bastard|dick|cunt|whore|slut)\b/i,
  /\b(madarchod|behenchod|bhosdike|chutiya|gandu|harami|kamina|randi)\b/i,
  /\b(kill yourself|kys|i will kill you|die bitch|shoot you)\b/i,
  /\b(nigger|faggot|retard|spastic)\b/i,
];

function normalizeText(raw) {
  return raw
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Two-layer chat moderation:
 * 1) Fast deterministic profanity/slur/threat filter (0 ms)
 * 2) Gemini safety check for nuanced harassment/abuse (falls back cleanly if unavailable)
 */
export async function moderateChatMessage(text, { llmCall = generateGeminiText } = {}) {
  const normalized = normalizeText(text);
  const compact = normalized.replace(/\s+/g, '');
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(normalized) || pattern.test(text)) {
      return {
        allowed: false,
        reason: 'Message contains abusive or harassing language',
      };
    }
  }

  // Catch space-obfuscated profanity like "f u c k" without false-positives on normal words
  if (
    /(fuck|motherfucker|shit|bitch|asshole|bastard|cunt|nigger|faggot|madarchod|behenchod|bhosdike|chutiya|gandu)/i.test(
      compact
    )
  ) {
    return {
      allowed: false,
      reason: 'Message contains abusive or harassing language',
    };
  }

  const aiResult = await llmCall({
    feature: 'moderation',
    systemPrompt:
      'You are a strict live cricket chat moderator. Reply ONLY with "ALLOW" for normal cricket banter/excitement/critique, or "BLOCK: <short reason>" for abuse, hate speech, threats, harassment, or explicit profanity.',
    userPrompt: `Classify this fan chat message:\n"${text}"`,
    temperature: 0,
    maxOutputTokens: 40,
    timeoutMs: 2500,
  });

  if (aiResult.ok && aiResult.text.toUpperCase().startsWith('BLOCK')) {
    const reason =
      aiResult.text.replace(/^BLOCK\s*:?\s*/i, '').trim() || 'Flagged by AI moderation';
    return { allowed: false, reason };
  }

  return { allowed: true, reason: null };
}
