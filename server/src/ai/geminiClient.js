import { config } from '../config.js';

const cooldownUntil = new Map();
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function getCandidateModels() {
  const list = [config.gemini.model, ...FALLBACK_MODELS].filter(Boolean);
  return [...new Set(list)];
}

/**
 * Calls Google Gemini REST API with per-(feature, model) quota isolation
 * and automatic model fallback if a model hits 429 or 404.
 */
export async function generateGeminiText({
  feature = 'default',
  systemPrompt = '',
  userPrompt,
  temperature = 0.2,
  maxOutputTokens = 450,
  timeoutMs = 7000,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!config.gemini.apiKey) {
    return { ok: false, reason: 'no_api_key', text: '' };
  }

  const models = getCandidateModels();
  let lastReason = 'unavailable';

  for (const model of models) {
    const key = `${feature}:${model}`;
    if (Date.now() < (cooldownUntil.get(key) || 0)) {
      lastReason = 'cooldown';
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(config.gemini.apiKey)}`;

      const generationConfig = {
        temperature,
        maxOutputTokens,
      };
      if (model.startsWith('gemini-2.5')) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const body = {
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig,
      };

      if (systemPrompt) {
        body.systemInstruction = { parts: [{ text: systemPrompt }] };
      }

      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (res.status === 429) {
        cooldownUntil.set(key, Date.now() + 60_000);
        lastReason = 'quota_exceeded';
        continue;
      }

      if (res.status === 404) {
        cooldownUntil.set(key, Date.now() + 300_000);
        lastReason = 'model_not_found';
        continue;
      }

      if (!res.ok) {
        lastReason = `http_${res.status}`;
        continue;
      }

      const data = await res.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (!text) {
        lastReason = 'empty_response';
        continue;
      }

      return { ok: true, reason: 'ok', model, text };
    } catch (err) {
      lastReason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, reason: lastReason, text: '' };
}

export function resetGeminiCooldowns() {
  cooldownUntil.clear();
}
