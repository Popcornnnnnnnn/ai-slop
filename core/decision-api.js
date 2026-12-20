/**
 * Unified AI classification client supporting:
 * 1. Domestic / OpenAI-compatible Chat Completions (Zhipu GLM-4-Flash free, SiliconFlow, DeepSeek, DashScope, Custom)
 * 2. Google Gemini Decision 1 (gemini-decision-1)
 * 3. TypeSafe Jev (jev-latest)
 */

import { buildDefaultChannelSettings, getChannel, listChannels } from './channel-registry.js';

export const GEMINI_DECISION_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions';
export const GEMINI_DECISION_MODEL = 'gemini-decision-1';
export const JEV_DEFAULT_ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
export const JEV_DEFAULT_MODEL = 'jev-latest';

export const OPENAI_DEFAULT_PRESET = 'zhipu';
export const OPENAI_PRESETS = Object.freeze({
  zhipu: Object.freeze({
    id: 'zhipu',
    name: '智谱 GLM-4-Flash（长期免费·免翻墙）',
    endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: 'glm-4-flash',
    keyPlaceholder: '智谱 API Key...',
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    usageUrl: 'https://open.bigmodel.cn/finance-center/resource-package/package-mgmt',
    billingUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    costHint: 'GLM-4-Flash 长期免费 · 国内手机号 30 秒领 Key'
  }),
  siliconflow: Object.freeze({
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow（免费额度·免翻墙）',
    endpoint: 'https://api.siliconflow.cn/v1/chat/completions',
    model: 'Qwen/Qwen2.5-7B-Instruct',
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    usageUrl: 'https://cloud.siliconflow.cn/expensebill',
    billingUrl: 'https://cloud.siliconflow.cn/account/ak',
    costHint: 'Qwen2.5-7B 免费 · 注册即送额度'
  }),
  deepseek: Object.freeze({
    id: 'deepseek',
    name: 'DeepSeek（官方直连·免翻墙）',
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    usageUrl: 'https://platform.deepseek.com/usage',
    billingUrl: 'https://platform.deepseek.com/top_up',
    costHint: '官方直连 · 成本极低'
  }),
  dashscope: Object.freeze({
    id: 'dashscope',
    name: '阿里百炼 Qwen（国内直连·免翻墙）',
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    model: 'qwen-turbo',
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://bailian.console.aliyun.com/?apiKey=1',
    usageUrl: 'https://bailian.console.aliyun.com/',
    billingUrl: 'https://bailian.console.aliyun.com/?apiKey=1',
    costHint: '新人免费额度 · 极速响应'
  }),
  custom: Object.freeze({
    id: 'custom',
    name: '自定义 OpenAI 兼容接口（豆包 / Ollama / 中转）',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    keyPlaceholder: 'sk-... 或自定义 Token',
    keyUrl: '',
    usageUrl: '',
    billingUrl: '',
    costHint: '任意 /chat/completions 接口均可接入'
  })
});

export const OPENAI_DEFAULT_ENDPOINT = OPENAI_PRESETS[OPENAI_DEFAULT_PRESET].endpoint;
export const OPENAI_DEFAULT_MODEL = OPENAI_PRESETS[OPENAI_DEFAULT_PRESET].model;

export const THREAD_BATCH_SIZE = 12;
export const FEED_BATCH_SIZE = 8;
export const SINGLE_INPUT_MAX_CHARS = 3500;
export const THREAD_INPUT_MAX_CHARS = 20000;
export const AUTH_PAUSE_MS = 3 * 60 * 1000;

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  provider: 'openai',
  openaiPreset: OPENAI_DEFAULT_PRESET,
  apiKeyOpenai: '',
  modelOpenai: OPENAI_DEFAULT_MODEL,
  endpointOpenai: OPENAI_DEFAULT_ENDPOINT,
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

  const presetId = OPENAI_PRESETS[raw?.openaiPreset] ? raw.openaiPreset : OPENAI_DEFAULT_PRESET;
  const preset = OPENAI_PRESETS[presetId];
  const apiKeyOpenai = String(raw?.apiKeyOpenai || '').trim();
  const apiKeyGemini = String(raw?.apiKeyGemini || '').trim();
  const apiKeyJev = String(raw?.apiKeyJev || '').trim();

  let provider;
  if (raw?.provider === 'openai' || raw?.provider === 'gemini' || raw?.provider === 'jev') {
    provider = raw.provider;
  } else if (apiKeyGemini && !apiKeyOpenai) {
    provider = 'gemini';
  } else if (apiKeyJev && !apiKeyOpenai) {
    provider = 'jev';
  } else {
    provider = DEFAULT_SETTINGS.provider;
  }

  const thresholdNum = Number(raw?.threshold ?? DEFAULT_SETTINGS.threshold);
  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_SETTINGS.enabled,
    provider,
    openaiPreset: presetId,
    apiKeyOpenai,
    modelOpenai: String(raw?.modelOpenai || preset.model).trim() || preset.model,
    endpointOpenai: String(raw?.endpointOpenai || preset.endpoint).trim() || preset.endpoint,
    apiKeyGemini,
    apiKeyJev,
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
  const openaiKey = String(localCfg?.apiKeyOpenai || '').trim();
  const gemKey = String(localCfg?.apiKeyGemini || '').trim();
  const jevKey = String(localCfg?.apiKeyJev || '').trim();
  if (!merged.apiKeyOpenai && openaiKey) {
    merged.apiKeyOpenai = openaiKey;
    changed = true;
  }
  if (!merged.apiKeyGemini && gemKey) {
    merged.apiKeyGemini = gemKey;
    changed = true;
  }
  if (!merged.apiKeyJev && jevKey) {
    merged.apiKeyJev = jevKey;
    changed = true;
  }
  if (changed && !merged.apiKeyOpenai && merged.provider === 'openai' && merged.apiKeyGemini) {
    merged.provider = 'gemini';
  }
  return { settings: merged, changed };
}

export function getActiveAuth(settings) {
  const s = normalizeSettings(settings);
  if (s.provider === 'openai') {
    return {
      provider: 'openai',
      preset: s.openaiPreset,
      apiKey: s.apiKeyOpenai,
      model: s.modelOpenai,
      endpoint: s.endpointOpenai
    };
  }
  if (s.provider === 'jev') {
    return { provider: 'jev', apiKey: s.apiKeyJev, model: s.modelJev, endpoint: s.endpointJev };
  }
  return { provider: 'gemini', apiKey: s.apiKeyGemini, model: s.modelGemini, endpoint: s.endpointGemini };
}

export function hasActiveApiKey(settings) {
  return Boolean(getActiveAuth(settings).apiKey);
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

export function parseOpenAIJsonContent(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) text = fenced[1].trim();
  try {
    return JSON.parse(text);
  } catch (_) {}
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch (_) {}
  }
  return null;
}

function buildOpenAIChatMessages(stateText, questions) {
  const qKeys = Object.keys(questions || {});
  if (qKeys.length === 1 && qKeys[0] === 'ping_test') {
    return [
      {
        role: 'system',
        content: '你是严格 JSON 分类器。只输出合法 JSON 对象，不要输出任何额外解释或 Markdown。'
      },
      {
        role: 'user',
        content: `${stateText}\n\n请仅输出 JSON：{"ping_test": 0.95}`
      }
    ];
  }

  if (questions?.ai_slop) {
    const categories = Object.keys(questions?.category?.criteria || {});
    const allowed = categories.length > 0 ? categories.join(' | ') : 'ad | clickbait | slop_gen | fluff | shill | spam | clean';
    const instr = String(questions.ai_slop.instructions || '').trim();
    return [
      {
        role: 'system',
        content:
          '你是严格 JSON 内容质量判别器（测水不测人）。只输出一个合法 JSON 对象，禁止输出 Markdown 或解释。\n' +
          '输出格式：{"ai_slop": <0到1之间小数>, "category": "<可选标签之一>"}。\n' +
          `可选 category 标签：${allowed}`
      },
      {
        role: 'user',
        content: `判定标准：\n${instr}\n\n待判定内容：\n${stateText}\n\n请严格按 JSON 格式返回。`
      }
    ];
  }

  const itemKeys = qKeys.filter(k => !k.endsWith('_cat'));
  const sampleCatQ = questions[`${itemKeys[0]}_cat`];
  const categories = Object.keys(sampleCatQ?.criteria || {});
  const allowed = categories.length > 0 ? categories.join(' | ') : 'ad | clickbait | slop_gen | fluff | shill | spam | clean';
  const schemaPreview = itemKeys
    .slice(0, 2)
    .map(k => `"${k}":{"p":0.15,"c":"clean"}`)
    .join(',');

  return [
    {
      role: 'system',
      content:
        '你是严格 JSON 批量内容质量判别器（测水不测人）。只输出一个合法 JSON 对象，禁止输出 Markdown 或多余文字。\n' +
        `必须为以下每一个编号输出条目：${itemKeys.join(', ')}。\n` +
        `每项格式为 {"p": <0到1小数，表示属于低诚意软广/标题党/洗稿/水军/引流的概率>, "c": "<标签>"}。\n` +
        `高诚意 AI 作品或有具体参数/实测增量的内容请给低分并标 clean。\n` +
        `可选标签 c：${allowed}。\n` +
        `示例：{${schemaPreview}}`
    },
    {
      role: 'user',
      content: `${stateText}\n\n请仅为 [${itemKeys.join(', ')}] 返回严格 JSON 对象。`
    }
  ];
}

function normalizeOpenAIAnswers(parsed, questions) {
  const answers = {};
  if (!parsed || typeof parsed !== 'object') return answers;
  const src = parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : parsed;

  if (questions?.ping_test) {
    const val = src.ping_test ?? src.p ?? src.score ?? src.ai_slop;
    const p = clamp01(Number(val));
    if (p != null) answers.ping_test = { type: 'noul', noul: p };
    return answers;
  }

  if (questions?.ai_slop) {
    const rawScore = src.ai_slop ?? src.p ?? src.score ?? src.probability;
    const p = clamp01(Number(typeof rawScore === 'object' ? (rawScore?.p ?? rawScore?.score ?? rawScore?.noul) : rawScore));
    if (p != null) answers.ai_slop = { type: 'noul', noul: p };
    const cat = src.category ?? src.c ?? (typeof rawScore === 'object' ? rawScore?.c : null);
    if (typeof cat === 'string' && cat.trim()) {
      answers.category = { type: 'choice', choice: cat.trim() };
    }
    return answers;
  }

  const itemKeys = Object.keys(questions || {}).filter(k => !k.endsWith('_cat'));
  for (const k of itemKeys) {
    const entry = src[k];
    if (entry == null) continue;
    if (typeof entry === 'number' || typeof entry === 'string') {
      const p = clamp01(Number(entry));
      if (p != null) answers[k] = { type: 'noul', noul: p };
      const cat = src[`${k}_cat`];
      if (typeof cat === 'string' && cat.trim()) {
        answers[`${k}_cat`] = { type: 'choice', choice: cat.trim() };
      }
      continue;
    }
    if (typeof entry === 'object') {
      const p = clamp01(Number(entry.p ?? entry.score ?? entry.probability ?? entry.noul ?? entry.ai_slop));
      if (p != null) answers[k] = { type: 'noul', noul: p };
      const cat = entry.c ?? entry.category ?? entry.choice ?? src[`${k}_cat`];
      if (typeof cat === 'string' && cat.trim()) {
        answers[`${k}_cat`] = { type: 'choice', choice: cat.trim() };
      }
    }
  }
  return answers;
}

async function postOpenAIChatDecision(stateText, questions, auth, fetchImpl, timeoutMs) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${auth.apiKey}`
  };
  const messages = buildOpenAIChatMessages(stateText, questions);
  const itemCount = Object.keys(questions || {}).filter(k => !k.endsWith('_cat')).length;
  const maxTokens = Math.min(900, Math.max(120, itemCount * 42 + 60));

  const makeBody = withJsonFormat => {
    const body = {
      model: auth.model,
      messages,
      temperature: 0.1,
      max_tokens: maxTokens
    };
    if (withJsonFormat) {
      body.response_format = { type: 'json_object' };
    }
    return body;
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutMs, 18000));
  let useJsonFormat = true;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetchImpl(auth.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(makeBody(useJsonFormat)),
        signal: controller.signal
      });
      if (res.status === 400 && useJsonFormat) {
        const detail = await readApiError(res);
        if (/response_format|json_object|unsupported/i.test(detail)) {
          useJsonFormat = false;
          continue;
        }
        throw new Error(`http_400 ${detail}`);
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt < 1) {
          await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        const detail = await readApiError(res);
        let retryTag = '';
        const hdrRetry = res.headers?.get?.('retry-after');
        const hdrSec = Number(hdrRetry);
        if (Number.isFinite(hdrSec) && hdrSec > 0) {
          retryTag = ` [retryAfter=${Math.ceil(hdrSec)}s]`;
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
      const rawJson = await res.json();
      const content = rawJson?.choices?.[0]?.message?.content;
      const contentText = Array.isArray(content)
        ? content.map(part => part?.text || '').join('\n')
        : String(content || '');
      const parsed = parseOpenAIJsonContent(contentText);
      const answers = normalizeOpenAIAnswers(parsed, questions);
      const inputTokens = Number(rawJson?.usage?.prompt_tokens ?? rawJson?.usage?.input_tokens ?? 0) || 0;
      const outputTokens = Number(rawJson?.usage?.completion_tokens ?? rawJson?.usage?.output_tokens ?? 0) || 0;
      return {
        json: {
          model: rawJson?.model || auth.model,
          answers,
          usage: {
            total_input_tokens: inputTokens,
            total_output_tokens: outputTokens
          }
        },
        provider: 'openai',
        model: rawJson?.model || auth.model,
        inputTokens
      };
    }
    throw new Error('api_retry_exhausted');
  } finally {
    clearTimeout(timer);
  }
}

export async function postDecision(inputPayload, questions, settings, fetchImpl = fetch, timeoutMs = 12000) {
  if (apiPause && Date.now() < apiPause.until) {
    throw new Error(`api_paused: ${apiPause.reason}`);
  }
  const auth = getActiveAuth(settings);
  if (!auth.apiKey) {
    throw new Error('missing_api_key');
  }

  const stateText = Array.isArray(inputPayload)
    ? inputPayload.filter(p => p?.type === 'text').map(p => p.text).join('\n')
    : inputPayload;

  if (auth.provider === 'openai') {
    return postOpenAIChatDecision(stateText, questions, auth, fetchImpl, timeoutMs);
  }

  const isGemini = auth.provider === 'gemini';
  const headers = { 'Content-Type': 'application/json' };
  if (isGemini) {
    headers['x-goog-api-key'] = auth.apiKey;
  } else {
    headers.Authorization = `Bearer ${auth.apiKey}`;
  }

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
