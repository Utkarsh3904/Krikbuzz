import { config } from '../config.js';

const featureCooldownUntil = new Map();

/**
 * Calls Google Gemini REST API with per-feature quota isolation so a 429 on
 * commentary never blocks Ask the Match or chat moderation.
 */
export async function generateGeminiText({
  feature = 'default',
  systemPrompt = '',
  userPrompt,
  temperature = 0.2,
  maxOutputTokens = 300,
  timeoutMs = 4000,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!config.gemini.apiKey) {
    return { ok: false, reason: 'no_api_key', text: '' };
  }

  const now = Date.now();
  const cooldownUntil = featureCooldownUntil.get(feature) || 0;
  if (now < cooldownUntil) {
    return { ok: false, reason: 'cooldown', text: '' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.gemini.model
    )}:generateContent?key=${encodeURIComponent(config.gemini.apiKey)}`;

    const body = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
      },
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
      // Isolate quota cooldown to this specific feature only (60s)
      featureCooldownUntil.set(feature, Date.now() + 60_000);
      return { ok: false, reason: 'quota_exceeded', text: '' };
    }

    if (!res.ok) {
      return { ok: false, reason: `http_${res.status}`, text: '' };
    }

    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!text) {
      return { ok: false, reason: 'empty_response', text: '' };
    }

    return { ok: true, reason: 'ok', text };
  } catch (err) {
    const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    return { ok: false, reason, text: '' };
  } finally {
    clearTimeout(timer);
  }
}

export function resetGeminiCooldowns() {
  featureCooldownUntil.clear();
}
