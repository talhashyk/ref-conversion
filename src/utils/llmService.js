import {
  GEMINI_MODELS,
  LOG_BATCH_PROMPT_STATS,
  RATE_LIMIT_BACKOFF_BASE_MS,
  RATE_LIMIT_BACKOFF_CAP_MS,
  DEEPSEEK_MODEL,
  CLAUDE_MODEL,
} from '../constants.js';
import { GEMINI_REFERENCES_RESPONSE_JSON_SCHEMA } from './geminiRefSchema.js';
import { hashRefString } from './helpers.js';
import { getRefCache, setRefCache } from './refCache.js';
import { jsonReferencesToResults } from './refJsonToXml.js';

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';

const JSON_ONLY_SYSTEM =
  'You reply with one valid JSON object only — no markdown fences, no explanation. ' +
  'The object must have a top-level key "references" (array) shaped exactly as the user describes.';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function rateLimitWaitMs(attemptIndex) {
  const exp = Math.min(
    RATE_LIMIT_BACKOFF_CAP_MS,
    RATE_LIMIT_BACKOFF_BASE_MS * Math.pow(2, attemptIndex)
  );
  return exp + Math.random() * 1500;
}

export function extractJsonFromText(raw) {
  let t = (raw || '').trim();
  t = t.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  return JSON.parse(t);
}

function ensureReferencesShape(data) {
  if (!data?.references || !Array.isArray(data.references)) {
    throw new Error('Model JSON missing "references" array');
  }
  return data;
}

/**
 * @param {string} prompt
 * @param {string} apiKey
 * @param {AbortSignal} signal
 * @param {{ responseJsonSchema?: object, retryState?: { budget: number, attempts: number } }} options
 */
async function callGemini(prompt, apiKey, signal, options = {}) {
  const { responseJsonSchema, retryState } = options;
  if (!apiKey) throw new Error('No Gemini API key');

  for (const model of GEMINI_MODELS) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

    const generationConfig = {
      temperature: 0.1,
      maxOutputTokens: 8192,
    };
    if (responseJsonSchema) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseJsonSchema = responseJsonSchema;
    }

    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
        }
      );
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error('Network error — check your connection');
    }

    if (res.ok) {
      if (retryState) retryState.attempts = 0;

      const data = await res.json();
      const cand = data.candidates?.[0];
      if (!cand) {
        const br = data.promptFeedback?.blockReason;
        throw new Error(br ? `Blocked: ${br}` : 'No response from Gemini');
      }

      let text = cand.content?.parts?.[0]?.text || '';
      text = text.trim();

      if (responseJsonSchema) {
        try {
          return extractJsonFromText(text);
        } catch {
          throw new Error('Gemini returned invalid JSON');
        }
      }

      return text
        .replace(/^```xml\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
    }

    const err = await res.json().catch(() => ({}));
    const msg = err.error?.message || '';
    const lower = msg.toLowerCase();
    const isRateLimit =
      res.status === 429 || lower.includes('quota') || lower.includes('resource_exhausted');
    const isNotFound = res.status === 404 || lower.includes('not found');

    if (isRateLimit || isNotFound) {
      if (isRateLimit && retryState) {
        if (retryState.budget <= 0) {
          throw new Error('Gemini rate limit budget exhausted for this run');
        }
        retryState.budget -= 1;
        const wait = rateLimitWaitMs(retryState.attempts);
        retryState.attempts += 1;
        await sleep(wait);
      } else if (isRateLimit) {
        await sleep(rateLimitWaitMs(0));
      }
      continue;
    }

    throw new Error(msg || `Gemini HTTP ${res.status}`);
  }

  throw new Error('All Gemini models failed');
}

/**
 * @param {string} prompt
 * @param {string} apiKey
 * @param {AbortSignal} signal
 */
async function callDeepSeekJson(prompt, apiKey, signal) {
  if (!apiKey) throw new Error('No DeepSeek API key');

  const res = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      temperature: 0.1,
      max_tokens: 8192,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: JSON_ONLY_SYSTEM },
        { role: 'user', content: prompt },
      ],
    }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = data.error?.message || data.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }

  const content = data.choices?.[0]?.message?.content;
  if (!content || !String(content).trim()) {
    throw new Error('Empty response from DeepSeek');
  }

  try {
    return extractJsonFromText(content);
  } catch {
    throw new Error('DeepSeek returned invalid JSON');
  }
}

/**
 * @param {string} prompt
 * @param {string} apiKey
 * @param {AbortSignal} signal
 */
async function callClaudeJson(prompt, apiKey, signal) {
  if (!apiKey) throw new Error('No Claude API key');

  const res = await fetch(CLAUDE_URL, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey.trim(),
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: 8192,
      temperature: 0.1,
      system: JSON_ONLY_SYSTEM,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = data.error?.message || `Claude HTTP ${res.status}`;
    throw new Error(msg);
  }

  const blocks = data.content;
  const textBlock = Array.isArray(blocks)
    ? blocks.find((b) => b.type === 'text')
    : null;
  const text = textBlock?.text || '';
  if (!text.trim()) {
    throw new Error('Empty response from Claude');
  }

  try {
    return extractJsonFromText(text);
  } catch {
    throw new Error('Claude returned invalid JSON');
  }
}

/**
 * Order: DeepSeek → Gemini → Claude.
 * @param {string} prompt
 * @param {{ deepseek?: string, gemini?: string, claude?: string }} apiKeys
 * @param {AbortSignal} signal
 * @param {{ retryState?: { budget: number, attempts: number } }} options
 */
export async function fetchReferencesJson(prompt, apiKeys, signal, options = {}) {
  const { retryState } = options;
  const errs = [];

  const dk = apiKeys.deepseek?.trim();
  const gm = apiKeys.gemini?.trim();
  const cl = apiKeys.claude?.trim();

  if (!dk && !gm && !cl) {
    throw new Error('No API keys configured — set DeepSeek, Gemini, and/or Claude in constants.js');
  }

  if (dk) {
    try {
      const data = await callDeepSeekJson(prompt, dk, signal);
      ensureReferencesShape(data);
      if (LOG_BATCH_PROMPT_STATS) console.info('[ref-xml] provider: DeepSeek');
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      errs.push(`DeepSeek: ${e.message}`);
    }
  }

  if (gm) {
    try {
      const data = await callGemini(prompt, gm, signal, {
        responseJsonSchema: GEMINI_REFERENCES_RESPONSE_JSON_SCHEMA,
        retryState,
      });
      ensureReferencesShape(data);
      if (LOG_BATCH_PROMPT_STATS) console.info('[ref-xml] provider: Gemini');
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      errs.push(`Gemini: ${e.message}`);
    }
  }

  if (cl) {
    try {
      const data = await callClaudeJson(prompt, cl, signal);
      ensureReferencesShape(data);
      if (LOG_BATCH_PROMPT_STATS) console.info('[ref-xml] provider: Claude');
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      errs.push(`Claude: ${e.message}`);
    }
  }

  throw new Error(errs.join(' · ') || 'All providers failed');
}

/**
 * Convert a batch: cache lookup, then LLM JSON + map to XML.
 * @param {{ ref: string, idx: number }[]} batch
 * @param {string} systemPromptJson
 * @param {{ deepseek?: string, gemini?: string, claude?: string }} apiKeys
 * @param {AbortSignal} signal
 * @param {{ retryState?: { budget: number, attempts: number }, batchStats?: { batchIndex: number } }} options
 */
export async function convertBatch(batch, systemPromptJson, apiKeys, signal, options = {}) {
  const { retryState, batchStats } = options;

  const merged = new Map();
  const uncached = [];

  for (const { ref, idx } of batch) {
    const key = hashRefString(ref);
    const hit = getRefCache(key);
    if (hit) {
      merged.set(idx, { idx, xml: hit.xml, positional: hit.positional });
    } else {
      uncached.push({ ref, idx, key });
    }
  }

  if (uncached.length === 0) {
    return batch.map(({ idx }) => merged.get(idx));
  }

  const refBlock = uncached
    .map(({ ref, idx }) => {
      const n = idx + 1;
      return `=== Reference #${n} (label MUST be ${n}, id will be r${n}) ===\n${ref}`;
    })
    .join('\n\n');

  const prompt =
    systemPromptJson +
    '\n\nExtract ALL of the following references into JSON "references" array:\n\n' +
    refBlock;

  if (LOG_BATCH_PROMPT_STATS && batchStats) {
    const chars = prompt.length;
    const approxTok = Math.ceil(chars / 4);
    const hits = batch.length - uncached.length;
    console.info(
      `[ref-xml] batch ${batchStats.batchIndex + 1}: API ${uncached.length}/${batch.length} refs (${hits} cached), ~${approxTok} tok, ${chars} chars`
    );
  }

  const data = await fetchReferencesJson(prompt, apiKeys, signal, { retryState });

  const references = data.references;
  const apiRows = jsonReferencesToResults(
    references,
    uncached.map(({ idx, key }) => ({ idx, cacheKey: key }))
  );

  for (const row of apiRows) {
    if (row.xml) {
      setRefCache(row.cacheKey, { xml: row.xml, positional: row.positional });
    }
    merged.set(row.idx, { idx: row.idx, xml: row.xml, positional: row.positional });
  }

  return batch.map(({ idx }) => {
    const r = merged.get(idx);
    return r || { idx, xml: null, positional: false };
  });
}
