import './core/i18n.js';
import { getChannel, listChannels } from './core/channel-registry.js';
import {
  DEFAULT_SETTINGS,
  classifyApiError,
  classifyThread,
  getActiveAuth,
  mergeLocalDefaults,
  normalizeSettings,
  pingProvider,
  resetApiPause
} from './core/decision-api.js';

const SETTINGS_KEY = 'aislop_settings';
const CACHE_KEY = 'aislop_cache';
const CACHE_SCHEMA_VERSION = 'v3';
const STATS_KEY = 'aislop_stats';
const CACHE_MAX_ITEMS = 2000;
const IMAGE_CACHE_MAX = 200;
const IMAGE_MAX_EDGE = 384;
const IMAGE_MAX_RAW_BYTES = 4 * 1024 * 1024;
const IMAGE_FAST_PASS_MAX_BYTES = 120 * 1024;
const IMAGE_FALLBACK_MAX_BYTES = 800 * 1024;
const MAX_CONCURRENT_API = 2;
const MIN_API_GAP_MS = 450;

let loaded = false;
let loadPromise = null;
let cachedSettings = normalizeSettings(DEFAULT_SETTINGS);
let verdictCache = new Map();
let imageCache = new Map();
let stats = defaultStats();
let lastCall = null;
let apiInflight = 0;
let lastApiStartAt = 0;
const apiWaitQueue = [];
const recentRequestTs = [];
let rateLimitUntil = 0;
let consecutiveRateLimits = 0;

function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function defaultTodayStats(date = getLocalDateKey()) {
  return {
    date,
    requests: 0,
    inputTokens: 0,
    scanned: 0,
    flagged: 0,
    rateLimits: 0
  };
}

function ensureTodayStats() {
  const todayKey = getLocalDateKey();
  if (!stats.today || stats.today.date !== todayKey) {
    stats.today = defaultTodayStats(todayKey);
  }
  return stats.today;
}

function recordApiRequestTs() {
  const now = Date.now();
  recentRequestTs.push(now);
  while (recentRequestTs.length > 0 && now - recentRequestTs[0] > 60000) {
    recentRequestTs.shift();
  }
}

function getQuotaTelemetry() {
  const now = Date.now();
  while (recentRequestTs.length > 0 && now - recentRequestTs[0] > 60000) {
    recentRequestTs.shift();
  }
  return {
    rpm: recentRequestTs.length,
    rateLimitRemainingMs: Math.max(0, rateLimitUntil - now),
    today: { ...ensureTodayStats() },
    lastErrorKind: lastCall?.errorKind || null
  };
}

function acquireApiSlot() {
  return new Promise(resolve => {
    const tryStart = () => {
      if (apiInflight >= MAX_CONCURRENT_API) {
        apiWaitQueue.push(tryStart);
        return;
      }
      const now = Date.now();
      const wait = Math.max(0, lastApiStartAt + MIN_API_GAP_MS - now);
      if (wait > 0) {
        setTimeout(() => tryStart(), wait);
        return;
      }
      apiInflight += 1;
      lastApiStartAt = Date.now();
      resolve();
    };
    tryStart();
  });
}

function releaseApiSlot() {
  apiInflight = Math.max(0, apiInflight - 1);
  if (apiWaitQueue.length > 0) {
    const next = apiWaitQueue.shift();
    next();
  }
}

async function runPacedApiCall(fn) {
  await acquireApiSlot();
  try {
    recordApiRequestTs();
    ensureTodayStats().requests += 1;
    return await fn();
  } finally {
    releaseApiSlot();
  }
}

function redactError(msg, settings) {
  let text = String(msg || '');
  for (const secret of [settings?.apiKeyOpenai, settings?.apiKeyGemini, settings?.apiKeyJev]) {
    const trimmed = String(secret || '').trim();
    if (trimmed) {
      text = text.split(trimmed).join('[redacted]');
    }
  }
  return text;
}

function defaultStats() {
  const byChannel = {};
  for (const ch of listChannels()) {
    byChannel[ch.id] = { scanned: 0, flagged: 0 };
  }
  return {
    total: { scanned: 0, flagged: 0, inputTokens: 0 },
    byChannel,
    today: defaultTodayStats()
  };
}

function normalizeStats(raw) {
  const base = defaultStats();
  if (raw?.total) {
    base.total.scanned = Number(raw.total.scanned) || 0;
    base.total.flagged = Number(raw.total.flagged) || 0;
    base.total.inputTokens = Number(raw.total.inputTokens) || 0;
  }
  const todayKey = getLocalDateKey();
  if (raw?.today && raw.today.date === todayKey) {
    base.today = {
      date: todayKey,
      requests: Number(raw.today.requests) || 0,
      inputTokens: Number(raw.today.inputTokens) || 0,
      scanned: Number(raw.today.scanned) || 0,
      flagged: Number(raw.today.flagged) || 0,
      rateLimits: Number(raw.today.rateLimits) || 0
    };
  }
  for (const ch of listChannels()) {
    const c = raw?.byChannel?.[ch.id];
    if (c) {
      base.byChannel[ch.id] = {
        scanned: Number(c.scanned) || 0,
        flagged: Number(c.flagged) || 0
      };
    }
  }
  return base;
}

function hashText(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeCacheKey(channelId, item, settings) {
  const auth = getActiveAuth(settings);
  const kind = item?.kind || 'comment';
  const fingerprint = hashText(`${item?.text || ''}|${item?.imageUrl || ''}`);
  const scope = auth.provider === 'openai' ? `${auth.provider}:${hashText(auth.endpoint)}` : auth.provider;
  return `${CACHE_SCHEMA_VERSION}|${channelId}|${kind}|${scope}|${auth.model}|${item.id}|${fingerprint}`;
}

function normalizeImageUrl(rawUrl) {
  let s = String(rawUrl || '').trim();
  if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
  if (s.startsWith('//')) s = `https:${s}`;
  try {
    const u = new URL(s);
    if (
      u.protocol === 'http:' &&
      (u.hostname.endsWith('xhscdn.com') ||
        u.hostname.endsWith('twimg.com') ||
        u.hostname.endsWith('hdslb.com'))
    ) {
      u.protocol = 'https:';
    }
    return u.protocol === 'https:' ? u.href : '';
  } catch (_) {
    return '';
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageAsBase64(rawUrl) {
  const url = normalizeImageUrl(rawUrl);
  if (!url) return null;
  if (imageCache.has(url)) return imageCache.get(url);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, { credentials: 'omit', signal: controller.signal });
    if (!res.ok) return null;
    const contentType = String(res.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength === 0 || buf.byteLength > IMAGE_MAX_RAW_BYTES) return null;

    let encoded = null;
    if (
      ['image/jpeg', 'image/png', 'image/webp'].includes(contentType) &&
      buf.byteLength <= IMAGE_FAST_PASS_MAX_BYTES
    ) {
      encoded = { data: bytesToBase64(new Uint8Array(buf)), mimeType: contentType };
    } else if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
      let bitmap = null;
      try {
        bitmap = await createImageBitmap(new Blob([buf], { type: contentType }));
        const maxDim = Math.max(bitmap.width, bitmap.height);
        const scale = maxDim > IMAGE_MAX_EDGE ? IMAGE_MAX_EDGE / maxDim : 1;
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, width, height);
          const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
          const outBuf = await outBlob.arrayBuffer();
          encoded = { data: bytesToBase64(new Uint8Array(outBuf)), mimeType: 'image/jpeg' };
        }
      } catch (_) {
        // Fallback to raw image fast-pass below if OffscreenCanvas decoding fails on Firefox/Safari
      } finally {
        if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      }
    }

    if (
      !encoded &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(contentType) &&
      buf.byteLength <= IMAGE_FALLBACK_MAX_BYTES
    ) {
      encoded = { data: bytesToBase64(new Uint8Array(buf)), mimeType: contentType };
    }

    if (encoded) {
      if (imageCache.size >= IMAGE_CACHE_MAX) {
        const oldestKey = imageCache.keys().next().value;
        if (oldestKey !== undefined) imageCache.delete(oldestKey);
      }
      imageCache.set(url, encoded);
    }
    return encoded;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadLocalConfig() {
  try {
    const url = chrome.runtime.getURL('local-config.json');
    const res = await fetch(url);
    if (!res.ok) return {};
    return await res.json();
  } catch (_) {
    return {};
  }
}

async function ensureLoaded() {
  if (loaded) return;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const data = await chrome.storage.local.get([SETTINGS_KEY, CACHE_KEY, STATS_KEY, 'uiLanguage']);
    // Older local-only installs may have scanned posts without ever saving settings.
    if (data[SETTINGS_KEY] || data[CACHE_KEY] || data[STATS_KEY]) {
      cachedSettings = normalizeSettings(data[SETTINGS_KEY] || DEFAULT_SETTINGS);
    } else {
      const language = globalThis.SlopI18n.resolveLanguage(data.uiLanguage, chrome.i18n.getUILanguage());
      const provider = language === 'en' ? 'gemini' : DEFAULT_SETTINGS.provider;
      const initial = { ...DEFAULT_SETTINGS, provider };
      cachedSettings = mergeLocalDefaults(initial, await loadLocalConfig()).settings;
      // Persist the first choice once. Later UI language changes are display-only.
      await chrome.storage.local.set({ [SETTINGS_KEY]: cachedSettings });
    }
    verdictCache = new Map();
    const rawCache = data[CACHE_KEY] || {};
    for (const [k, v] of Object.entries(rawCache)) {
      if (v && typeof v.pct === 'number') {
        verdictCache.set(k, v);
      }
    }
    stats = normalizeStats(data[STATS_KEY]);
    loaded = true;
  })();
  return loadPromise;
}

async function reinjectOpenTabs() {
  if (!chrome.scripting || !chrome.tabs?.query) return;
  const manifest = chrome.runtime.getManifest();
  const scripts = Array.isArray(manifest?.content_scripts) ? manifest.content_scripts : [];
  for (const cs of scripts) {
    const matches = Array.isArray(cs?.matches) ? cs.matches : [];
    if (matches.length === 0) continue;
    let tabs = [];
    try {
      tabs = await chrome.tabs.query({ url: matches });
    } catch (_) {
      continue;
    }
    for (const tab of tabs) {
      if (!tab?.id || tab.discarded) continue;
      try {
        if (Array.isArray(cs.css) && cs.css.length > 0) {
          await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: cs.css });
        }
        if (Array.isArray(cs.js) && cs.js.length > 0) {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: cs.js });
        }
      } catch (_) {}
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureLoaded().catch(() => {});
  reinjectOpenTabs().catch(() => {});
});

async function persistCacheAndStats() {
  if (verdictCache.size > CACHE_MAX_ITEMS) {
    const entries = Array.from(verdictCache.entries()).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0));
    const drop = entries.length - CACHE_MAX_ITEMS;
    for (let i = 0; i < drop; i++) {
      verdictCache.delete(entries[i][0]);
    }
  }
  const cacheObj = Object.fromEntries(verdictCache.entries());
  await chrome.storage.local.set({
    [CACHE_KEY]: cacheObj,
    [STATS_KEY]: stats
  });
}

async function handleClassifyItems(payload) {
  await ensureLoaded();
  const settings = cachedSettings;
  const channelId = String(payload?.channelId || '');

  if (!settings.enabled || !settings.channels?.[channelId]?.enabled) {
    return { ok: true, disabled: true, results: {}, stats };
  }

  const auth = getActiveAuth(settings);
  if (!auth.apiKey) {
    return { ok: false, error: 'missing_api_key', localMode: true, provider: auth.provider, results: {}, stats };
  }

  const items = Array.isArray(payload?.items) ? payload.items : [];
  const pageContext = payload?.pageContext || null;
  const deepRecheck = Boolean(payload?.deepRecheck);
  const results = {};
  const misses = [];
  const prevCachedById = new Map();

  for (const item of items) {
    if (!item || !item.id) continue;
    const key = makeCacheKey(channelId, item, settings);
    if (!deepRecheck && verdictCache.has(key)) {
      results[item.id] = { ...verdictCache.get(key), cached: true };
    } else {
      if (verdictCache.has(key)) {
        prevCachedById.set(item.id, verdictCache.get(key));
      }
      misses.push(item);
    }
  }

  if (misses.length > 0) {
    const nowPre = Date.now();
    if (nowPre < rateLimitUntil) {
      const remainingMs = rateLimitUntil - nowPre;
      const cooldownKind = lastCall?.errorKind === 'quota_exhausted' ? 'quota_exhausted' : 'rate_limited';
      return {
        ok: false,
        error: 'rate_limit_cooldown',
        errorKind: cooldownKind,
        retryAfterMs: remainingMs,
        results,
        stats,
        lastCall,
        quota: getQuotaTelemetry()
      };
    }

    const startedAt = Date.now();
    try {
      const ch = getChannel(channelId);
      const shouldAttachImage = item => {
        if (auth.provider !== 'gemini' || !item?.imageUrl) return false;
        if (item.kind !== 'feed') return true;
        if (ch?.feedImageStrategy === 'text_first') {
          return deepRecheck;
        }
        return true;
      };
      const enrichedMisses = misses.some(shouldAttachImage)
        ? await Promise.all(
            misses.map(async it => {
              if (!shouldAttachImage(it)) return it;
              const imageData = await fetchImageAsBase64(it.imageUrl);
              return imageData ? { ...it, imageData } : it;
            })
          )
        : misses;
      const { results: fresh, inputTokens } = await runPacedApiCall(() =>
        classifyThread(channelId, enrichedMisses, pageContext, settings)
      );
      const now = Date.now();
      const today = ensureTodayStats();
      if (!stats.byChannel[channelId]) {
        stats.byChannel[channelId] = { scanned: 0, flagged: 0 };
      }
      let okCount = 0;
      let firstErr = null;
      for (const item of misses) {
        const res = fresh[item.id];
        if (!res) continue;
        if (!res.error && typeof res.pct === 'number') {
          const isDeepChecked = deepRecheck || Boolean(res.deepChecked);
          const upgraded = { ...res, deepChecked: isDeepChecked };
          results[item.id] = upgraded;
          okCount += 1;
          const key = makeCacheKey(channelId, item, settings);
          verdictCache.set(key, { ...upgraded, ts: now });

          const prev = prevCachedById.get(item.id);
          const nextFlagged = upgraded.pct >= settings.threshold;
          if (!prev) {
            stats.total.scanned += 1;
            stats.byChannel[channelId].scanned += 1;
            today.scanned += 1;
            if (nextFlagged) {
              stats.total.flagged += 1;
              stats.byChannel[channelId].flagged += 1;
              today.flagged += 1;
            }
          } else {
            const wasFlagged = prev.pct >= settings.threshold;
            if (!wasFlagged && nextFlagged) {
              stats.total.flagged += 1;
              stats.byChannel[channelId].flagged += 1;
              today.flagged += 1;
            } else if (wasFlagged && !nextFlagged) {
              stats.total.flagged = Math.max(0, stats.total.flagged - 1);
              stats.byChannel[channelId].flagged = Math.max(0, stats.byChannel[channelId].flagged - 1);
              today.flagged = Math.max(0, today.flagged - 1);
            }
          }
        } else {
          results[item.id] = res;
          if (res.error && !firstErr) {
            firstErr = redactError(res.error, settings);
          }
        }
      }
      stats.total.inputTokens += inputTokens || 0;
      today.inputTokens += inputTokens || 0;

      if (okCount > 0) {
        consecutiveRateLimits = 0;
        rateLimitUntil = 0;
        lastCall = {
          ok: true,
          latencyMs: now - startedAt,
          inputTokens: inputTokens || 0,
          error: null,
          errorKind: null,
          at: now
        };
        await persistCacheAndStats();
      } else {
        const errMsg = firstErr || 'classify_empty';
        const classified = classifyApiError(errMsg);
        let cooldownMs = classified.retryAfterMs || 0;
        if (classified.kind === 'rate_limited') {
          today.rateLimits += 1;
          consecutiveRateLimits += 1;
          cooldownMs = Math.min(30000, Math.max(classified.retryAfterMs || 8000, 8000 * consecutiveRateLimits));
          rateLimitUntil = Date.now() + cooldownMs;
        } else if (classified.kind === 'quota_exhausted') {
          today.rateLimits += 1;
          cooldownMs = Math.max(classified.retryAfterMs || 60000, 60000);
          rateLimitUntil = Date.now() + cooldownMs;
        }
        lastCall = {
          ok: false,
          latencyMs: now - startedAt,
          inputTokens: inputTokens || 0,
          error: errMsg,
          errorKind: classified.kind,
          at: now
        };
        await persistCacheAndStats();
        return {
          ok: false,
          error: errMsg,
          errorKind: classified.kind,
          retryAfterMs: cooldownMs,
          results,
          stats,
          lastCall,
          quota: getQuotaTelemetry()
        };
      }
    } catch (err) {
      const now = Date.now();
      const today = ensureTodayStats();
      const safeErr = redactError(err?.message || err, settings);
      const classified = classifyApiError(safeErr);
      let cooldownMs = classified.retryAfterMs || 0;
      if (classified.kind === 'rate_limited') {
        today.rateLimits += 1;
        consecutiveRateLimits += 1;
        cooldownMs = Math.min(30000, Math.max(classified.retryAfterMs || 8000, 8000 * consecutiveRateLimits));
        rateLimitUntil = Date.now() + cooldownMs;
      } else if (classified.kind === 'quota_exhausted') {
        today.rateLimits += 1;
        cooldownMs = Math.max(classified.retryAfterMs || 60000, 60000);
        rateLimitUntil = Date.now() + cooldownMs;
      }
      lastCall = {
        ok: false,
        latencyMs: now - startedAt,
        inputTokens: 0,
        error: safeErr,
        errorKind: classified.kind,
        at: now
      };
      await persistCacheAndStats().catch(() => {});
      return {
        ok: false,
        error: safeErr,
        errorKind: classified.kind,
        retryAfterMs: cooldownMs,
        results,
        stats,
        lastCall,
        quota: getQuotaTelemetry()
      };
    }
  }

  return { ok: true, results, stats, lastCall, quota: getQuotaTelemetry() };
}

let overlayCssCache = null;

async function getOverlayCss() {
  if (overlayCssCache !== null) return overlayCssCache;
  try {
    const res = await fetch(chrome.runtime.getURL('core/overlay.css'));
    if (res.ok) {
      overlayCssCache = await res.text();
      return overlayCssCache;
    }
  } catch (_) {}
  return '';
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      await ensureLoaded();
      const type = message?.type;

      if (type === 'GET_OVERLAY_CSS') {
        const css = await getOverlayCss();
        sendResponse({ ok: Boolean(css), css });
        return;
      }

      if (type === 'GET_STATE') {
        sendResponse({ ok: true, settings: cachedSettings, stats, lastCall, quota: getQuotaTelemetry() });
        return;
      }

      if (type === 'SAVE_SETTINGS') {
        cachedSettings = normalizeSettings(message?.settings || {});
        resetApiPause();
        rateLimitUntil = 0;
        consecutiveRateLimits = 0;
        await chrome.storage.local.set({ [SETTINGS_KEY]: cachedSettings });
        sendResponse({ ok: true, settings: cachedSettings, stats, quota: getQuotaTelemetry() });
        return;
      }

      if (type === 'PING_PROVIDER') {
        const candidate = message?.settings ? normalizeSettings(message.settings) : cachedSettings;
        const ping = await pingProvider(candidate);
        sendResponse(ping);
        return;
      }

      if (type === 'CLEAR_CACHE') {
        verdictCache.clear();
        imageCache.clear();
        stats = defaultStats();
        lastCall = null;
        rateLimitUntil = 0;
        consecutiveRateLimits = 0;
        resetApiPause();
        await chrome.storage.local.set({ [CACHE_KEY]: {}, [STATS_KEY]: stats });
        sendResponse({ ok: true, stats, quota: getQuotaTelemetry() });
        return;
      }

      if (type === 'CLASSIFY_ITEMS') {
        const res = await handleClassifyItems(message.payload);
        sendResponse(res);
        return;
      }

      sendResponse({ ok: false, error: 'unknown_message' });
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  })();
  return true;
});
