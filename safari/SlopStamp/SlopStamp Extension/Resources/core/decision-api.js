/**
 * Unified Decisions API client for Google Gemini Decision 1 (gemini-decision-1)
 * and TypeSafe Jev (jev-latest), parameterized by channel registry definitions.
 */

import { buildDefaultChannelSettings, getChannel, listChannels } from './channel-registry.js';

export const GEMINI_DECISION_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions';
export const GEMINI_DECISION_MODEL = 'gemini-decision-1';
export const JEV_DEFAULT_ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
export const JEV_DEFAULT_MODEL = 'jev-latest';

export const THREAD_BATCH_SIZE = 12;
export const FEED_BATCH_SIZE = 8;
export const SINGLE_INPUT_MAX_CHARS = 3500;
export const THREAD_INPUT_MAX_CHARS = 20000;
export const AUTH_PAUSE_MS = 3 * 60 * 1000;

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  provider: 'gemini',
  apiKeyGemini: '',
  apiKeyJev: '',
  modelGemini: GEMINI_DECISION_MODEL,
  modelJev: JEV_DEFAULT_MODEL,
  endpointGemini: GEMINI_DECISION_ENDPOINT,
  endpointJev: JEV_DEFAULT_ENDPOINT,
  threshold: 65,
  overlayStyle: 'red-x', // 'red-x' | 'stamp' | 'badge'
  hideHumanBadge: false,
  showMeter: true,
  stampSound: false,
  privacyBlur: false,
  channels: buildDefaultChannelSettings()
});

let apiPause = null;

export function resetApiPause() {
  apiPause = null;
}

export function normalizeSettings(raw = {}) {
  const defaults = buildDefaultChannelSettings();
  const mergedChannels = {};
  for (const ch of listChannels()) {
    const incoming = raw?.channels?.[ch.id] || {};
    const entry = {
      enabled: incoming.enabled !== undefined ? Boolean(incoming.enabled) : defaults[ch.id].enabled
    };
    for (const opt of ch.options || []) {
      entry[opt.key] = incoming[opt.key] !== undefined ? Boolean(incoming[opt.key]) : defaults[ch.id][opt.key];
    }
    mergedChannels[ch.id] = entry;
  }

  const thresholdNum = Number(raw?.threshold ?? DEFAULT_SETTINGS.threshold);
  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_SETTINGS.enabled,
    provider: raw?.provider === 'jev' ? 'jev' : 'gemini',
    apiKeyGemini: String(raw?.apiKeyGemini || '').trim(),
    apiKeyJev: String(raw?.apiKeyJev || '').trim(),
    modelGemini: String(raw?.modelGemini || GEMINI_DECISION_MODEL).trim() || GEMINI_DECISION_MODEL,
    modelJev: String(raw?.modelJev || JEV_DEFAULT_MODEL).trim() || JEV_DEFAULT_MODEL,
    endpointGemini: String(raw?.endpointGemini || GEMINI_DECISION_ENDPOINT).trim() || GEMINI_DECISION_ENDPOINT,
    endpointJev: String(raw?.endpointJev || JEV_DEFAULT_ENDPOINT).trim() || JEV_DEFAULT_ENDPOINT,
    threshold: Number.isFinite(thresholdNum)
      ? Math.min(95, Math.max(30, Math.round(thresholdNum)))
      : DEFAULT_SETTINGS.threshold,
    overlayStyle: ['red-x', 'stamp', 'badge'].includes(raw?.overlayStyle) ? raw.overlayStyle : 'red-x',
    hideHumanBadge: Boolean(raw?.hideHumanBadge),
    showMeter: raw?.showMeter !== undefined ? Boolean(raw.showMeter) : DEFAULT_SETTINGS.showMeter,
    stampSound: Boolean(raw?.stampSound),
    privacyBlur: Boolean(raw?.privacyBlur),
    channels: mergedChannels
  };
}

export function mergeLocalDefaults(settings, localCfg = {}) {
  const merged = normalizeSettings(settings);
  let changed = false;
  const gemKey = String(localCfg?.apiKeyGemini || '').trim();
  const jevKey = String(localCfg?.apiKeyJev || '').trim();
  if (!merged.apiKeyGemini && gemKey) {
    merged.apiKeyGemini = gemKey;
    changed = true;
  }
  if (!merged.apiKeyJev && jevKey) {
    merged.apiKeyJev = jevKey;
    changed = true;
  }
  return { settings: merged, changed };
}

export function getActiveAuth(settings) {
  const s = normalizeSettings(settings);
  if (s.provider === 'jev') {
    return { provider: 'jev', apiKey: s.apiKeyJev, model: s.modelJev, endpoint: s.endpointJev };
  }
  return { provider: 'gemini', apiKey: s.apiKeyGemini, model: s.modelGemini, endpoint: s.endpointGemini };
}

function requireChannel(channelId) {
  const ch = getChannel(channelId);
  if (!ch) throw new Error(`unknown_channel: ${channelId}`);
  return ch;
}

function getChannelPrompt(ch, itemKind) {
  if (itemKind === 'feed' && ch.feedPromptInstructions) {
    return {
      instructions: ch.feedPromptInstructions,
      categories: ch.feedPromptCategories || ch.promptCategories
    };
  }
  return {
    instructions: ch.promptInstructions,
    categories: ch.promptCategories
  };
}

export function buildSingleInput(channelId, item, pageContext = null, includeContext = true, options = {}) {
  const ch = requireChannel(channelId);
  const parts = [ch.formatItem(item, '')];
  if (includeContext) {
    const ctxText = ch.formatContext(pageContext || item?.pageContext);
    if (ctxText) parts.push(ctxText);
  }
  const textStr = parts.join('\n').slice(0, SINGLE_INPUT_MAX_CHARS);
  if (options.multimodal && item?.imageData?.data && item?.imageData?.mimeType) {
    return [
      { type: 'text', text: textStr },
      {
        type: 'image',
        data: item.imageData.data,
        mime_type: item.imageData.mimeType,
        resolution: 'low'
      }
    ];
  }
  return textStr;
}

export function buildThreadInput(channelId, pageContext, items, options = {}) {
  const ch = requireChannel(channelId);
  const itemKind = options.itemKind || (items.every(it => it?.kind === 'feed') ? 'feed' : 'comment');
  const { instructions } = getChannelPrompt(ch, itemKind);
  const ctxText = ch.formatContext(pageContext);
  const hasImages = Boolean(
    options.multimodal && items.some(it => it?.imageData?.data && it?.imageData?.mimeType)
  );

  if (hasImages) {
    const headerParts = [
      `平台: ${ch.name}${itemKind === 'feed' ? '（外层信息流）' : ''}\n判定标准:\n${instructions}`
    ];
    if (ctxText) headerParts.push(ctxText);
    headerParts.push('待判定内容列表（图文一一对应）:');
    const blocks = [{ type: 'text', text: headerParts.join('\n').slice(0, THREAD_INPUT_MAX_CHARS) }];
    items.forEach((it, idx) => {
      blocks.push({ type: 'text', text: ch.formatItem(it, `r${idx + 1}`).slice(0, 1200) });
      if (it?.imageData?.data && it?.imageData?.mimeType) {
        blocks.push({
          type: 'image',
          data: it.imageData.data,
          mime_type: it.imageData.mimeType,
          resolution: 'low'
        });
      }
    });
    return blocks;
  }

  const parts = [`平台: ${ch.name}\n判定标准:\n${instructions}`];
  if (ctxText) parts.push(ctxText);
  parts.push('待判定内容列表:');
  items.forEach((it, idx) => {
    parts.push(ch.formatItem(it, `r${idx + 1}`));
  });
  return parts.join('\n').slice(0, THREAD_INPUT_MAX_CHARS);
}

export function buildSingleQuestions(channelId, itemKind = 'comment') {
  const ch = requireChannel(channelId);
  const { instructions, categories } = getChannelPrompt(ch, itemKind);
  return {
    ai_slop: {
      type: 'noul',
      instructions
    },
    category: {
      type: 'choice',
      instructions: `这条 ${ch.name}${itemKind === 'feed' ? '信息流卡片' : '内容'}最符合哪一类？`,
      criteria: categories
    }
  };
}

export function buildThreadQuestions(channelId, items, itemKind = 'comment') {
  const ch = requireChannel(channelId);
  const { categories } = getChannelPrompt(ch, itemKind);
  const questions = {};
  items.forEach((_, idx) => {
    const k = `r${idx + 1}`;
    questions[k] = {
      type: 'noul',
      instructions: itemKind === 'feed'
        ? `按上述判定标准，[${k}]属于低诚意垃圾内容/软广/标题党/洗稿（SLOP）的概率有多高？（高投入高价值AI作品请判低分）`
        : `按上述判定标准，[${k}]属于零信息废话/刷评水军/托儿/引流（SLOP）的概率有多高？（有具体信息增量的回复即使由AI润色也请判低分）`
    };
    questions[`${k}_cat`] = {
      type: 'choice',
      instructions: `[${k}]最符合哪一类标签？`,
      criteria: categories
    };
  });
  return questions;
}

function clamp01(n) {
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

export function parseNoul(answer) {
  if (typeof answer === 'number') return clamp01(answer);
  if (answer && typeof answer.noul === 'number') return clamp01(answer.noul);
  if (answer && typeof answer.probability === 'number') return clamp01(answer.probability);
  return null;
}

export function parseChoice(answer) {
  if (!answer) return null;
  if (typeof answer === 'string') return answer;
  return answer.choice || null;
}

function extractUsageTokens(json) {
  return Number(
    json?.usage?.total_input_tokens ??
    json?.usageMetadata?.inputTokenCount ??
    json?.usage?.input_tokens ??
    json?.usage?.prompt_tokens ??
    0
  ) || 0;
}

export function isInputBlockedError(err) {
  return /http_400|Input blocked|sensitive|PROHIBITED|SAFETY/i.test(String(err?.message || err || ''));
}

export function classifyApiError(rawMsg) {
  const text = String(rawMsg || '');
  let retryAfterMs = 0;
  const tagMatch = text.match(/\[retryAfter=(\d+)s\]/i);
  const delayMatch = text.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (tagMatch) {
    retryAfterMs = Math.max(1000, Number(tagMatch[1]) * 1000);
  } else if (delayMatch) {
    retryAfterMs = Math.max(1000, Math.ceil(Number(delayMatch[1])) * 1000);
  }

  if (/http_401|http_403|api_paused|invalid key|api key not valid/i.test(text)) {
    return { kind: 'auth_error', retryAfterMs: 0 };
  }
  if (
    /(http_429|resource_exhausted|rate[\s_-]*limit|too many requests|quota)/i.test(text) &&
    /(per[\s_-]*day|daily|exceeded your current quota|billing|credit|insufficient|plan and billing|quota[\s_-]*exhausted)/i.test(text)
  ) {
    return { kind: 'quota_exhausted', retryAfterMs: Math.max(retryAfterMs, 60000) };
  }
  if (/http_429|resource_exhausted|rate[\s_-]*limit|too many requests|rate_limit_cooldown/i.test(text)) {
    return { kind: 'rate_limited', retryAfterMs: retryAfterMs || 8000 };
  }
  if (/AbortError|timeout_watchdog|timed out|\babort/i.test(text)) {
    return { kind: 'timeout', retryAfterMs: 3000 };
  }
  return { kind: 'other', retryAfterMs: 0 };
}

async function readApiError(res) {
  const raw = await res.text().catch(() => '');
  try {
    const j = JSON.parse(raw);
    if (j?.error?.message) return String(j.error.message);
    if (Array.isArray(j?.detail)) {
      return j.detail.map(d => `${(d.loc || []).filter(x => x !== 'body').join('.')}: ${d.msg}`).join('; ');
    }
    if (j?.detail?.message) return String(j.detail.message);
    if (j?.error) return typeof j.error === 'string' ? j.error : JSON.stringify(j.error);
  } catch (_) {}
  return raw.slice(0, 220) || `HTTP ${res.status}`;
}

export async function postDecision(inputPayload, questions, settings, fetchImpl = fetch, timeoutMs = 12000) {
  if (apiPause && Date.now() < apiPause.until) {
    throw new Error(`api_paused: ${apiPause.reason}`);
  }
  const auth = getActiveAuth(settings);
  if (!auth.apiKey) {
    throw new Error('missing_api_key');
  }

  const isGemini = auth.provider === 'gemini';
  const headers = { 'Content-Type': 'application/json' };
  if (isGemini) {
    headers['x-goog-api-key'] = auth.apiKey;
  } else {
    headers.Authorization = `Bearer ${auth.apiKey}`;
  }

  const stateText = Array.isArray(inputPayload)
    ? inputPayload.filter(p => p?.type === 'text').map(p => p.text).join('\n')
    : inputPayload;
  const payload = isGemini
    ? { model: auth.model, input: inputPayload, questions }
    : { model: auth.model, state: stateText, questions };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchImpl(auth.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (res.status === 429 || res.status >= 500) {
        if (attempt < 1) {
          await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        const detail = await readApiError(res);
        let retryTag = '';
        const hdrRetry = res.headers?.get?.('retry-after');
        const hdrSec = Number(hdrRetry);
        if (Number.isFinite(hdrSec) && hdrSec > 0) {
          retryTag = ` [retryAfter=${Math.ceil(hdrSec)}s]`;
        } else {
          const dm = detail.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i)
            || detail.match(/retry in (\d+(?:\.\d+)?)s/i);
          if (dm) {
            retryTag = ` [retryAfter=${Math.ceil(Number(dm[1]))}s]`;
          }
        }
        throw new Error(`http_${res.status} ${detail}${retryTag}`);
      }
      if (!res.ok) {
        const detail = await readApiError(res);
        const reason = `http_${res.status} ${detail}`;
        if (res.status === 401 || res.status === 403) {
          apiPause = {
            until: Date.now() + AUTH_PAUSE_MS,
            reason: `API Key 无效或无权限（${res.status}）`
          };
        }
        throw new Error(reason);
      }
      apiPause = null;
      const json = await res.json();
      return {
        json,
        provider: auth.provider,
        model: json?.model || auth.model,
        inputTokens: extractUsageTokens(json)
      };
    }
    throw new Error('api_retry_exhausted');
  } finally {
    clearTimeout(timer);
  }
}

function inferCategory(score, itemKind = 'comment') {
  if (score >= 0.65) return itemKind === 'feed' ? 'slop_gen' : 'fluff';
  if (score >= 0.4) return 'borderline';
  return 'clean';
}

export function parseSingleResponse(json, provider, model, itemKind = 'comment') {
  const answers = json?.answers || json?.data?.answers || {};
  const score = parseNoul(answers.ai_slop);
  if (score == null) throw new Error('bad_decision_response');
  const category = parseChoice(answers.category) || inferCategory(score, itemKind);
  return {
    score,
    pct: Math.round(score * 100),
    confidence: answers.ai_slop?.confidence ?? null,
    category,
    provider,
    model
  };
}

export function parseThreadResponse(json, items, provider, model, itemKind = 'comment') {
  const answers = json?.answers || json?.data?.answers || {};
  const results = {};
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const k = `r${i + 1}`;
    const score = parseNoul(answers[k]);
    if (score == null) {
      results[it.id] = { error: 'bad_decision_response' };
      continue;
    }
    const category = parseChoice(answers[`${k}_cat`]) || inferCategory(score, it?.kind || itemKind);
    results[it.id] = {
      score,
      pct: Math.round(score * 100),
      confidence: answers[k]?.confidence ?? null,
      category,
      provider,
      model
    };
  }
  return results;
}

export async function classifySingle(channelId, item, pageContext, settings, fetchImpl = fetch, options = {}) {
  const itemKind = options.itemKind || item?.kind || 'comment';
  const auth = getActiveAuth(settings);
  const useMultimodal = options.multimodal ?? (auth.provider === 'gemini');
  const timeoutMs = options.timeoutMs ?? (itemKind === 'feed' && useMultimodal ? 22000 : 14000);
  const questions = buildSingleQuestions(channelId, itemKind);
  const ctx = pageContext || item?.pageContext || null;
  let resp;
  try {
    resp = await postDecision(
      buildSingleInput(channelId, item, ctx, true, { multimodal: useMultimodal }),
      questions,
      settings,
      fetchImpl,
      timeoutMs
    );
  } catch (err) {
    if (isInputBlockedError(err) && (ctx || (useMultimodal && item?.imageData))) {
      resp = await postDecision(
        buildSingleInput(channelId, item, ctx, false, { multimodal: false }),
        questions,
        settings,
        fetchImpl,
        timeoutMs
      );
    } else {
      throw err;
    }
  }
  return {
    result: parseSingleResponse(resp.json, resp.provider, resp.model, itemKind),
    inputTokens: resp.inputTokens
  };
}

export async function classifyThread(channelId, items, pageContext, settings, fetchImpl = fetch) {
  if (!Array.isArray(items) || items.length === 0) {
    return { results: {}, inputTokens: 0 };
  }
  requireChannel(channelId);

  const itemKind = items.every(it => it?.kind === 'feed') ? 'feed' : 'comment';
  const auth = getActiveAuth(settings);
  const multimodal = auth.provider === 'gemini';
  const batchSize = itemKind === 'feed' ? FEED_BATCH_SIZE : THREAD_BATCH_SIZE;
  const timeoutMs = itemKind === 'feed' && multimodal ? 22000 : 14000;

  const results = {};
  let totalInputTokens = 0;

  for (let start = 0; start < items.length; start += batchSize) {
    const chunk = items.slice(start, start + batchSize);
    if (chunk.length === 1) {
      try {
        const single = await classifySingle(channelId, chunk[0], pageContext, settings, fetchImpl, {
          itemKind: chunk[0]?.kind || itemKind,
          multimodal,
          timeoutMs
        });
        results[chunk[0].id] = single.result;
        totalInputTokens += single.inputTokens;
      } catch (err) {
        results[chunk[0].id] = { error: String(err?.message || err) };
      }
      continue;
    }

    const input = buildThreadInput(channelId, pageContext, chunk, { itemKind, multimodal });
    const questions = buildThreadQuestions(channelId, chunk, itemKind);
    try {
      const resp = await postDecision(input, questions, settings, fetchImpl, timeoutMs);
      totalInputTokens += resp.inputTokens;
      Object.assign(results, parseThreadResponse(resp.json, chunk, resp.provider, resp.model, itemKind));
    } catch (err) {
      if (isInputBlockedError(err)) {
        const queue = [...chunk];
        const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
          while (queue.length > 0) {
            const item = queue.shift();
            if (!item) break;
            try {
              const single = await classifySingle(channelId, item, pageContext, settings, fetchImpl, {
                itemKind: item?.kind || itemKind,
                multimodal,
                timeoutMs
              });
              results[item.id] = single.result;
              totalInputTokens += single.inputTokens;
            } catch (err2) {
              results[item.id] = { error: String(err2?.message || err2) };
            }
          }
        });
        await Promise.all(workers);
      } else {
        const message = String(err?.message || err);
        chunk.forEach(item => {
          results[item.id] = { error: message };
        });
      }
    }
  }

  return { results, inputTokens: totalInputTokens };
}

export async function pingProvider(settings, fetchImpl = fetch) {
  resetApiPause();
  const t0 = Date.now();
  try {
    const resp = await postDecision(
      '评论者: @test_user\n评论: 这篇内容写得非常清晰实用，谢谢分享！',
      {
        ping_test: {
          type: 'noul',
          instructions: '这条测试消息是否像一条简短的中文社交评论？'
        }
      },
      settings,
      fetchImpl,
      15000
    );
    const score = parseNoul(resp.json?.answers?.ping_test ?? resp.json?.data?.answers?.ping_test);
    if (score == null) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        error: '响应格式异常：缺少 answers.ping_test'
      };
    }
    return {
      ok: true,
      latencyMs: Date.now() - t0,
      provider: resp.provider,
      model: resp.model,
      inputTokens: resp.inputTokens,
      outputTokens: Number(
        resp.json?.usage?.total_output_tokens ??
        resp.json?.usageMetadata?.outputTokenCount ??
        0
      ) || 0
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      error: String(err?.message || err)
    };
  }
}
