/**
 * Shared site-agnostic AI-SLOP overlay & scan engine.
 * Each site adapter in channels/<site>.js calls window.AiSlopEngine.registerChannel(adapter).
 */
(() => {
  if (window.AiSlopEngine) return;

  const COMMENT_BATCH_LIMIT = 12;
  const FEED_BATCH_LIMIT = 8;
  const FLUSH_DEBOUNCE_MS = 320;
  const VIEWPORT_DWELL_MS = 350;
  const WATCHDOG_COMMENT_MS = 14000;
  const WATCHDOG_FEED_MS = 28000;
  const MAX_INFLIGHT_BATCHES = 2;
  const MAX_AUTO_RETRIES = 2;
  const GRAY_ZONE_MIN = 30;
  const GRAY_ZONE_MAX = 70;
  const DEEP_CHECK_MIN_GAP_MS = 1800;
  const DEEP_CHECK_JITTER_MS = 400;
  const DEEP_CHECK_MAX_PER_MIN = 10;
  const DEEP_CHECK_QUEUE_MAX = 8;
  const DEEP_CHECK_PAUSE_MS = 10 * 60 * 1000;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const { t, setLanguage, errorText } = globalThis.SlopI18n;
  const REASON_LABELS = new Set([
    'ad', 'official_ad', 'goods_ad', 'clickbait', 'slop_gen', 'fluff', 'shill',
    'spam', 'clean', 'human', 'likely_ai', 'ai_slop', 'borderline'
  ]);
  const SLOP_REASON_KEYS = new Set([
    'ad',
    'official_ad',
    'goods_ad',
    'clickbait',
    'slop_gen',
    'fluff',
    'shill',
    'spam'
  ]);
  const getSlopTag = category => (SLOP_REASON_KEYS.has(category) ? t(category) : '');
  const registeredChannels = new Set();

  function registerChannel(adapter) {
    if (!adapter?.channelId || registeredChannels.has(adapter.channelId)) return;
    registeredChannels.add(adapter.channelId);
    let settings = {
      enabled: true,
      provider: 'openai',
      openaiPreset: 'zhipu',
      apiKeyOpenai: '',
      apiKeyGemini: '',
      apiKeyJev: '',
      threshold: 65,
      overlayStyle: 'red-x',
      hideHumanBadge: false,
      channels: {}
    };

    function hasConfiguredApiKey(s = settings) {
      if (!s) return false;
      if (s.provider === 'openai') return Boolean(String(s.apiKeyOpenai || '').trim());
      if (s.provider === 'jev') return Boolean(String(s.apiKeyJev || '').trim());
      return Boolean(String(s.apiKeyGemini || '').trim());
    }

    const verdictById = new Map();
    const pendingIds = new Set();
    const queuedMap = new Map();
    const dwellTimers = new Map();
    const revealedIds = new Set();
    const stampedOnceIds = new Set();
    const deepQueue = new Map();
    const deepAttemptedIds = new Set();
    const deepFetchTimestamps = [];

    let flushTimer = null;
    let observeTimer = null;
    let lastUrl = location.href;
    let noticeDismissed = false;
    let meterDismissed = false;
    let intersectionObserver = null;
    let mutationObserver = null;
    let deepRunning = false;
    let deepPausedUntil = 0;
    let lastDeepFetchAt = 0;
    let inflightBatches = 0;
    let queuePausedUntil = 0;
    const autoRetryCounts = new Map();
    let audioCtx = null;
    let lastSoundAt = 0;
    let shadowCssText = '';
    let shadowCssPromise = null;
    const pendingShadowRoots = new Set();

    const hostClass = adapter.hostClass || `aislop-ch-${adapter.channelId}`;

    function injectShadowStyle(root) {
      if (!root || !(root instanceof ShadowRoot) || !shadowCssText) return;
      if (root.querySelector('.aislop-shadow-css')) return;
      const style = document.createElement('style');
      style.className = 'aislop-shadow-css';
      style.textContent = shadowCssText;
      root.insertBefore(style, root.firstChild);
    }

    function ensureShadowCss(root) {
      if (!root || !(root instanceof ShadowRoot)) return;
      if (shadowCssText) {
        injectShadowStyle(root);
        return;
      }
      pendingShadowRoots.add(root);
      if (!shadowCssPromise) {
        shadowCssPromise = chrome.runtime
          .sendMessage({ type: 'GET_OVERLAY_CSS' })
          .then(res => {
            if (res?.ok && res.css) {
              shadowCssText = res.css;
              for (const pending of pendingShadowRoots) {
                injectShadowStyle(pending);
              }
              pendingShadowRoots.clear();
            }
          })
          .catch(() => {
            shadowCssPromise = null;
          });
      }
    }

    function getChannelSettings() {
      return settings.channels?.[adapter.channelId] || { enabled: true };
    }

    function isChannelActive() {
      const chCfg = getChannelSettings();
      return Boolean(settings.enabled && chCfg.enabled !== false);
    }

    function getAllElements() {
      if (typeof adapter.queryElements === 'function') {
        return adapter.queryElements();
      }
      return Array.from(document.querySelectorAll(adapter.selector));
    }

    function elementsForId(id) {
      if (typeof adapter.queryElements === 'function') {
        return adapter.queryElements().filter(el => el.dataset.aislopId === id);
      }
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(id)
        : String(id).replace(/"/g, '\\"');
      const selectors = adapter.selector
        .split(',')
        .map(s => `${s.trim()}[data-aislop-id="${escaped}"]`)
        .join(', ');
      return document.querySelectorAll(selectors);
    }

    function sendMessageWithWatchdog(message, watchdogMs = WATCHDOG_COMMENT_MS) {
      let timer = null;
      return Promise.race([
        chrome.runtime.sendMessage(message),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout_watchdog')), watchdogMs);
        })
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
    }

    function applyHostClasses(el, itemKind, isAi) {
      el.classList.add('aislop-host', hostClass, `aislop-kind-${itemKind || 'comment'}`);
      if (getComputedStyle(el).position === 'static') {
        el.classList.add('aislop-pos-rel');
      }
      if (settings.privacyBlur && isChannelActive() && el.getRootNode() instanceof ShadowRoot) {
        el.classList.add('aislop-privacy-blur-host');
      }
      if (typeof adapter.getExtraClasses === 'function') {
        el.classList.add(...adapter.getExtraClasses(isAi, el));
      }
    }

    function clearOverlay(el) {
      el.classList.remove(
        'aislop-host',
        hostClass,
        'aislop-pos-rel',
        'aislop-kind-comment',
        'aislop-kind-feed',
        'aislop-flagged',
        'aislop-revealed',
        'aislop-xhs-compact',
        'aislop-bili-compact',
        'aislop-privacy-blur-host'
      );
      delete el.dataset.aislopRenderKey;
      el.querySelectorAll(':scope > .aislop-backdrop, :scope > .aislop-pill').forEach(node => node.remove());
    }

    function makeRenderKey(id, itemKind, verdict) {
      if (verdict.pending) return `${id}|${itemKind}|pending`;
      if (verdict.error) return `${id}|${itemKind}|err|${verdict.error}`;
      return [
        id,
        itemKind,
        Number(verdict.pct) || 0,
        verdict.category || '',
        verdict.provider || '',
        verdict.rechecking ? 1 : 0,
        verdict.deepChecked ? 1 : 0,
        settings.threshold,
        settings.overlayStyle,
        settings.hideHumanBadge ? 1 : 0,
        revealedIds.has(id) ? 1 : 0
      ].join('|');
    }

    function hashId(str) {
      let h = 2166136261;
      const s = String(str || '');
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    }

    function ensureInkDefs(rootNode = document) {
      const targetRoot = rootNode instanceof ShadowRoot ? rootNode : document;
      if (targetRoot.querySelector('.aislop-svg-defs')) return;
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'aislop-svg-defs');
      svg.setAttribute('aria-hidden', 'true');
      const defs = document.createElementNS(SVG_NS, 'defs');
      const filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', 'aislop-ink-grunge');
      filter.setAttribute('x', '-8%');
      filter.setAttribute('y', '-12%');
      filter.setAttribute('width', '116%');
      filter.setAttribute('height', '124%');

      const turb = document.createElementNS(SVG_NS, 'feTurbulence');
      turb.setAttribute('type', 'fractalNoise');
      turb.setAttribute('baseFrequency', '0.065');
      turb.setAttribute('numOctaves', '2');
      turb.setAttribute('seed', '7');
      turb.setAttribute('result', 'noise');

      const disp = document.createElementNS(SVG_NS, 'feDisplacementMap');
      disp.setAttribute('in', 'SourceGraphic');
      disp.setAttribute('in2', 'noise');
      disp.setAttribute('scale', '2.2');
      disp.setAttribute('xChannelSelector', 'R');
      disp.setAttribute('yChannelSelector', 'G');

      filter.appendChild(turb);
      filter.appendChild(disp);
      defs.appendChild(filter);
      svg.appendChild(defs);
      if (targetRoot instanceof ShadowRoot) {
        targetRoot.appendChild(svg);
      } else {
        (document.body || document.documentElement).appendChild(svg);
      }
    }

    function playStampSound() {
      if (!settings.stampSound || document.hidden) return;
      const now = Date.now();
      if (now - lastSoundAt < 140) return;
      lastSoundAt = now;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
        const t0 = audioCtx.currentTime;

        const bufSize = Math.max(1, Math.floor(audioCtx.sampleRate * 0.065));
        const noiseBuf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.28));
        }
        const noiseSrc = audioCtx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        const lp = audioCtx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1600, t0);
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0.24, t0);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.065);
        noiseSrc.connect(lp);
        lp.connect(noiseGain);
        noiseGain.connect(audioCtx.destination);
        noiseSrc.start(t0);
        noiseSrc.stop(t0 + 0.066);

        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t0);
        osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.09);
        const oscGain = audioCtx.createGain();
        oscGain.gain.setValueAtTime(0.28, t0);
        oscGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);
        osc.connect(oscGain);
        oscGain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.098);
      } catch (_) {}
    }

    function syncPrivacyBlur() {
      const active = Boolean(isChannelActive() && settings.privacyBlur);
      document.documentElement.classList.toggle('aislop-privacy-blur', active);
      if (typeof adapter.queryElements === 'function') {
        getAllElements().forEach(el => {
          if (el.getRootNode() instanceof ShadowRoot) {
            el.classList.toggle('aislop-privacy-blur-host', active);
          }
        });
      }
    }

    function updatePageMeter() {
      if (!isChannelActive() || !settings.showMeter || meterDismissed) {
        document.querySelector('.aislop-meter')?.remove();
        return;
      }
      const seen = new Map();
      getAllElements().forEach(el => {
        const id = el.dataset.aislopId;
        if (!id || seen.has(id)) return;
        const v = verdictById.get(id);
        if (!v || v.pending || v.error || typeof v.pct !== 'number') return;
        seen.set(id, v);
      });
      const total = seen.size;
      if (total === 0) {
        document.querySelector('.aislop-meter')?.remove();
        return;
      }
      let flagged = 0;
      for (const v of seen.values()) {
        if (v.pct >= settings.threshold) flagged += 1;
      }
      const localOnlyMode = !hasConfiguredApiKey(settings);
      const ratio = Math.round((flagged / total) * 100);
      const levelClass = localOnlyMode
        ? (flagged > 0 ? 'level-mid' : 'level-low')
        : (ratio >= 50 ? 'level-high' : ratio >= 25 ? 'level-mid' : 'level-low');

      let meter = document.querySelector('.aislop-meter');
      if (!meter) {
        meter = document.createElement('div');
        const dot = document.createElement('span');
        dot.className = 'aislop-meter-dot';
        const label = document.createElement('span');
        label.className = 'aislop-meter-label';
        const count = document.createElement('span');
        count.className = 'aislop-meter-count';
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'aislop-meter-close';
        close.textContent = '×';
        close.addEventListener('click', () => {
          meterDismissed = true;
          meter.remove();
        });
        meter.appendChild(dot);
        meter.appendChild(label);
        meter.appendChild(count);
        meter.appendChild(close);
        (document.body || document.documentElement).appendChild(meter);
      }
      meter.className = `aislop-meter ${levelClass}`;
      if (localOnlyMode) {
        meter.querySelector('.aislop-meter-label').textContent = t('blocked', flagged);
        meter.querySelector('.aislop-meter-count').textContent = t('noKey');
      } else {
        meter.querySelector('.aislop-meter-label').textContent = t('ratio', ratio);
        meter.querySelector('.aislop-meter-count').textContent = `${flagged}/${total}`;
      }
    }

    function buildSlopStampSvg(id, subLabel = '', rootNode = document) {
      ensureInkDefs(rootNode);
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'aislop-svg-stamp');
      svg.setAttribute('viewBox', '0 0 340 160');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

      const angle = -13 - (hashId(id) % 11);
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('transform', `rotate(${angle} 170 80)`);
      group.setAttribute('filter', 'url(#aislop-ink-grunge)');

      const outerRect = document.createElementNS(SVG_NS, 'rect');
      outerRect.setAttribute('x', '16');
      outerRect.setAttribute('y', '22');
      outerRect.setAttribute('width', '308');
      outerRect.setAttribute('height', '116');
      outerRect.setAttribute('rx', '14');
      outerRect.setAttribute('fill', 'rgba(239, 68, 68, 0.06)');
      outerRect.setAttribute('stroke', '#ef4444');
      outerRect.setAttribute('stroke-opacity', '0.78');
      outerRect.setAttribute('stroke-width', '7');
      group.appendChild(outerRect);

      const innerRect = document.createElementNS(SVG_NS, 'rect');
      innerRect.setAttribute('x', '26');
      innerRect.setAttribute('y', '32');
      innerRect.setAttribute('width', '288');
      innerRect.setAttribute('height', '96');
      innerRect.setAttribute('rx', '8');
      innerRect.setAttribute('fill', 'none');
      innerRect.setAttribute('stroke', '#ef4444');
      innerRect.setAttribute('stroke-opacity', '0.48');
      innerRect.setAttribute('stroke-width', '2.4');
      group.appendChild(innerRect);

      const mainText = document.createElementNS(SVG_NS, 'text');
      mainText.setAttribute('x', '173');
      // Leave room for the second line, including a three-digit score.
      const longLabel = /^[A-Z]{7,}/.test(subLabel);
      mainText.setAttribute('y', longLabel ? '85' : subLabel ? '92' : '106');
      mainText.setAttribute('text-anchor', 'middle');
      mainText.setAttribute('font-size', longLabel ? '68' : subLabel ? '76' : '86');
      mainText.setAttribute('font-weight', '900');
      mainText.setAttribute('letter-spacing', '8');
      mainText.setAttribute('fill', '#ef4444');
      mainText.setAttribute('fill-opacity', '0.62');
      mainText.setAttribute('font-family', "Impact, 'Arial Black', -apple-system, BlinkMacSystemFont, sans-serif");
      mainText.textContent = 'SLOP';
      group.appendChild(mainText);

      if (subLabel) {
        const subText = document.createElementNS(SVG_NS, 'text');
        subText.setAttribute('x', '170');
        subText.setAttribute('y', '119');
        subText.setAttribute('text-anchor', 'middle');
        subText.setAttribute('font-size', '18');
        subText.setAttribute('font-weight', '800');
        subText.setAttribute('letter-spacing', longLabel ? '1' : '3');
        subText.setAttribute('fill', '#ef4444');
        subText.setAttribute('fill-opacity', '0.66');
        subText.setAttribute('font-family', "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif");
        subText.textContent = subLabel;
        group.appendChild(subText);
      }

      svg.appendChild(group);
      return svg;
    }

    function renderVerdict(el, id, verdict) {
      if (!isChannelActive() || !verdict) {
        clearOverlay(el);
        return;
      }

      const itemKind = el.dataset.aislopKind || 'comment';
      const renderKey = makeRenderKey(id, itemKind, verdict);
      if (el.dataset.aislopRenderKey === renderKey) {
        return;
      }

      clearOverlay(el);
      ensureShadowCss(el.getRootNode());

      if (verdict.pending) {
        applyHostClasses(el, itemKind, false);
        const pill = document.createElement('div');
        pill.className = 'aislop-pill is-pending';
        pill.textContent = t('checking');
        el.appendChild(pill);
        el.dataset.aislopRenderKey = renderKey;
        return;
      }

      if (verdict.error) {
        applyHostClasses(el, itemKind, false);
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'aislop-pill is-error';
        pill.title = t('retryHint', errorText(verdict.error));
        pill.textContent = t('retry');
        const stop = e => {
          e.preventDefault();
          e.stopPropagation();
        };
        pill.addEventListener('mousedown', stop);
        pill.addEventListener('click', e => {
          stop(e);
          verdictById.delete(id);
          queuedMap.delete(id);
          pendingIds.delete(id);
          processElement(el, true, adapter.getPageContext());
        });
        el.appendChild(pill);
        el.dataset.aislopRenderKey = renderKey;
        return;
      }

      const pct = Number(verdict.pct) || 0;
      const isSlop = pct >= settings.threshold;
      const isSuspect = !isSlop && pct >= 40;

      if (!isSlop && !isSuspect && settings.hideHumanBadge) {
        el.dataset.aislopRenderKey = renderKey;
        return;
      }

      applyHostClasses(el, itemKind, isSlop);

      const pill = document.createElement('div');
      const providerTag =
        verdict.provider === 'local-rule'
          ? t('rules')
          : (verdict.provider === 'openai'
              ? t('ai', verdict.model || t('openai'))
              : (verdict.provider === 'jev' ? 'Jev' : 'Gemini Decision 1'));
      const recheckSuffix = verdict.rechecking ? t('rechecking') : '';
      const slopTag = getSlopTag(verdict.category);
      const reasonDisplay = REASON_LABELS.has(verdict.category) ? t(verdict.category) : (isSlop ? 'SLOP' : isSuspect ? t('borderline') : t('clean'));
      pill.title = t('tooltip', providerTag, pct, reasonDisplay, verdict.deepChecked ? t('checked') : '');

      if (isSlop) {
        pill.className = 'aislop-pill is-ai';
        const label = document.createElement('span');
        label.textContent = slopTag ? `SLOP · ${slopTag} ${pct}%${recheckSuffix}` : `SLOP ${pct}%${recheckSuffix}`;
        pill.appendChild(label);

        if (settings.overlayStyle !== 'badge') {
          el.classList.add('aislop-flagged');
          if (revealedIds.has(id)) {
            el.classList.add('aislop-revealed');
          }

          const backdrop = document.createElement('div');
          backdrop.setAttribute('aria-hidden', 'true');
          backdrop.className = 'aislop-backdrop style-slop-stamp';
          const stampSubLabel = settings.overlayStyle === 'stamp'
            ? (slopTag ? `${slopTag} · ${pct}%` : `SLOP ${pct}%`)
            : slopTag;
          const stampSvg = buildSlopStampSvg(
            id,
            stampSubLabel,
            el.getRootNode()
          );
          if (!revealedIds.has(id) && !stampedOnceIds.has(id)) {
            stampedOnceIds.add(id);
            stampSvg.classList.add('aislop-slam');
            playStampSound();
          }
          backdrop.appendChild(stampSvg);
          el.appendChild(backdrop);

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'aislop-reveal-btn';
          btn.textContent = revealedIds.has(id) ? t('cover') : t('peek');
          const stop = e => {
            e.preventDefault();
            e.stopPropagation();
          };
          btn.addEventListener('mousedown', stop);
          btn.addEventListener('click', e => {
            stop(e);
            if (revealedIds.has(id)) {
              revealedIds.delete(id);
              el.classList.remove('aislop-revealed');
              btn.textContent = t('peek');
            } else {
              revealedIds.add(id);
              el.classList.add('aislop-revealed');
              btn.textContent = t('cover');
            }
            el.dataset.aislopRenderKey = makeRenderKey(id, itemKind, verdict);
          });
          pill.appendChild(btn);
        }
      } else if (isSuspect) {
        pill.className = 'aislop-pill is-suspect';
        pill.textContent = slopTag ? t('suspectTag', slopTag, pct, recheckSuffix) : t('suspect', pct, recheckSuffix);
      } else {
        pill.className = 'aislop-pill is-human';
        pill.textContent = t('cleanScore', pct, recheckSuffix);
      }

      el.appendChild(pill);
      el.dataset.aislopRenderKey = renderKey;
    }

    function showNotice(text) {
      if (noticeDismissed) return;
      let box = document.querySelector('.aislop-notice');
      if (!box) {
        box = document.createElement('div');
        box.className = 'aislop-notice';
        const msg = document.createElement('span');
        msg.className = 'aislop-notice-text';
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'aislop-notice-close';
        close.textContent = '×';
        close.addEventListener('click', () => {
          noticeDismissed = true;
          box.remove();
        });
        box.appendChild(msg);
        box.appendChild(close);
        document.body.appendChild(box);
      }
      box.querySelector('.aislop-notice-text').textContent = text;
    }

    function hideNotice() {
      document.querySelector('.aislop-notice')?.remove();
    }

    function defaultNearVisible(el) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
      return rect.bottom >= -120 && rect.top <= window.innerHeight + 220;
    }

    function isElNearVisible(el) {
      return typeof adapter.isNearVisible === 'function'
        ? adapter.isNearVisible(el)
        : defaultNearVisible(el);
    }

    function cancelDwell(id) {
      if (!id) return;
      const entry = dwellTimers.get(id);
      if (!entry) return;
      clearTimeout(entry.timer);
      dwellTimers.delete(id);
    }

    function clearAllDwell() {
      for (const entry of dwellTimers.values()) {
        clearTimeout(entry.timer);
      }
      dwellTimers.clear();
    }

    function enqueueItem(el, item) {
      if (!item || !item.id || !isChannelActive()) return;
      cancelDwell(item.id);
      if (verdictById.has(item.id) || pendingIds.has(item.id) || queuedMap.has(item.id)) return;
      queuedMap.set(item.id, item);
      if (el && el.isConnected) {
        renderVerdict(el, item.id, { pending: true });
      }
      scheduleFlush();
    }

    function scheduleDwell(el, item) {
      if (!item || !item.id || !isChannelActive()) return;
      if (verdictById.has(item.id) || pendingIds.has(item.id) || queuedMap.has(item.id)) return;
      const existing = dwellTimers.get(item.id);
      if (existing) {
        existing.el = el;
        existing.item = item;
        return;
      }
      const entry = { el, item, timer: null };
      entry.timer = setTimeout(() => {
        dwellTimers.delete(item.id);
        if (!isChannelActive()) return;
        const curEl = entry.el;
        if (!curEl || !curEl.isConnected || curEl.dataset.aislopId !== item.id) return;
        if (!isElNearVisible(curEl)) return;
        enqueueItem(curEl, entry.item);
      }, VIEWPORT_DWELL_MS);
      dwellTimers.set(item.id, entry);
    }

    function processElement(el, forceQueue, pageContext) {
      if (!isChannelActive()) return;

      const chCfg = getChannelSettings();
      const item = adapter.extractItem(el, pageContext, chCfg);
      if (!item || !item.id) {
        if (el.dataset.aislopId) {
          cancelDwell(el.dataset.aislopId);
          clearOverlay(el);
          delete el.dataset.aislopId;
          delete el.dataset.aislopKind;
        }
        return;
      }

      if (el.dataset.aislopId && el.dataset.aislopId !== item.id) {
        cancelDwell(el.dataset.aislopId);
        clearOverlay(el);
      }
      el.dataset.aislopId = item.id;
      el.dataset.aislopKind = item.kind || 'comment';

      if (item.localVerdict) {
        const hadVerdict = verdictById.has(item.id);
        cancelDwell(item.id);
        queuedMap.delete(item.id);
        pendingIds.delete(item.id);
        verdictById.set(item.id, item.localVerdict);
        renderVerdict(el, item.id, item.localVerdict);
        if (!hadVerdict) {
          updatePageMeter();
        }
        return;
      }

      if (verdictById.has(item.id)) {
        cancelDwell(item.id);
        renderVerdict(el, item.id, verdictById.get(item.id));
        return;
      }

      if (!hasConfiguredApiKey(settings)) {
        cancelDwell(item.id);
        showNotice(t('localNotice'));
        return;
      }

      if (forceQueue) {
        enqueueItem(el, item);
        return;
      }

      if (isElNearVisible(el)) {
        scheduleDwell(el, item);
      } else {
        cancelDwell(item.id);
      }
    }

    function reRenderAllVisible() {
      const chCfg = getChannelSettings();
      const pageContext = adapter.getPageContext();
      getAllElements().forEach(el => {
        const id = el.dataset.aislopId;
        if (!id) return;
        if (!isChannelActive() || !adapter.extractItem(el, pageContext, chCfg)) {
          clearOverlay(el);
          delete el.dataset.aislopId;
          delete el.dataset.aislopKind;
          return;
        }
        if (verdictById.has(id)) {
          renderVerdict(el, id, verdictById.get(id));
        }
      });
      syncPrivacyBlur();
      updatePageMeter();
    }

    function observeAll() {
      if (typeof adapter.bindExtraListeners === 'function') {
        adapter.bindExtraListeners(scheduleObserve);
      }
      const pageContext = adapter.getPageContext();
      getAllElements().forEach(el => {
        if (!el.dataset.aislopObserved) {
          el.dataset.aislopObserved = '1';
          intersectionObserver.observe(el);
        }
        processElement(el, false, pageContext);
      });
    }

    function scheduleObserve() {
      if (observeTimer) return;
      observeTimer = setTimeout(() => {
        observeTimer = null;
        observeAll();
      }, 120);
    }

    function scheduleFlush(delayMs = FLUSH_DEBOUNCE_MS) {
      if (inflightBatches >= MAX_INFLIGHT_BATCHES) return;
      const waitUntil = Math.max(0, queuePausedUntil - Date.now());
      const wait = Math.max(Number(delayMs) || 0, waitUntil);
      if (flushTimer) {
        if (wait > FLUSH_DEBOUNCE_MS) {
          clearTimeout(flushTimer);
          flushTimer = null;
        } else {
          return;
        }
      }
      flushTimer = setTimeout(flushQueue, wait);
    }

    async function flushQueue() {
      flushTimer = null;
      if (!isChannelActive() || queuedMap.size === 0) {
        if (!isChannelActive()) queuedMap.clear();
        return;
      }
      if (inflightBatches >= MAX_INFLIGHT_BATCHES) return;
      const nowPre = Date.now();
      if (nowPre < queuePausedUntil) {
        scheduleFlush(queuePausedUntil - nowPre);
        return;
      }

      for (const [qId] of queuedMap.entries()) {
        const els = Array.from(elementsForId(qId));
        if (els.length > 0 && !els.some(isElNearVisible)) {
          queuedMap.delete(qId);
          els.forEach(el => clearOverlay(el));
        }
      }
      if (queuedMap.size === 0) return;

      const firstEntry = queuedMap.entries().next().value;
      if (!firstEntry) return;
      const batchKind = firstEntry[1]?.kind || 'comment';
      const limit = batchKind === 'feed' ? FEED_BATCH_LIMIT : COMMENT_BATCH_LIMIT;
      const watchdogMs = batchKind === 'feed' ? WATCHDOG_FEED_MS : WATCHDOG_COMMENT_MS;

      const batch = [];
      for (const [id, item] of queuedMap.entries()) {
        if ((item?.kind || 'comment') !== batchKind) continue;
        batch.push(item);
        queuedMap.delete(id);
        pendingIds.add(id);
        if (batch.length >= limit) break;
      }

      const pageContext = adapter.getPageContext();
      const clearBatch = () => {
        batch.forEach(it => {
          pendingIds.delete(it.id);
          elementsForId(it.id).forEach(el => clearOverlay(el));
        });
      };
      const markBatchError = errMsg => {
        const errVerdict = { error: errMsg || 'unknown_error' };
        batch.forEach(it => {
          pendingIds.delete(it.id);
          verdictById.set(it.id, errVerdict);
          elementsForId(it.id).forEach(el => renderVerdict(el, it.id, errVerdict));
        });
      };
      const requeueForCooldown = (existingResults = {}, fallbackErr = 'rate_limited') => {
        const errVerdict = { error: fallbackErr };
        batch.forEach(it => {
          pendingIds.delete(it.id);
          const partial = existingResults[it.id];
          if (partial && !partial.error && typeof partial.pct === 'number') {
            autoRetryCounts.delete(it.id);
            verdictById.set(it.id, partial);
            elementsForId(it.id).forEach(el => renderVerdict(el, it.id, partial));
            maybeEnqueueDeepCheck(it, partial);
            return;
          }
          const retries = autoRetryCounts.get(it.id) || 0;
          if (retries < MAX_AUTO_RETRIES) {
            autoRetryCounts.set(it.id, retries + 1);
            if (!queuedMap.has(it.id)) queuedMap.set(it.id, it);
            elementsForId(it.id).forEach(el => renderVerdict(el, it.id, { pending: true }));
          } else {
            verdictById.set(it.id, partial || errVerdict);
            elementsForId(it.id).forEach(el => renderVerdict(el, it.id, partial || errVerdict));
          }
        });
      };

      inflightBatches += 1;
      try {
        const resp = await sendMessageWithWatchdog({
          type: 'CLASSIFY_ITEMS',
          payload: {
            channelId: adapter.channelId,
            pageContext,
            items: batch
          }
        }, watchdogMs);

        if (resp?.disabled) {
          clearBatch();
          return;
        }

        if (!resp || !resp.ok) {
          if (resp?.error === 'missing_api_key') {
            showNotice(t('localNotice'));
            clearBatch();
            return;
          }
          if (resp?.errorKind === 'rate_limited') {
            const waitMs = Math.min(30000, Math.max(4000, Number(resp?.retryAfterMs) || 8000));
            queuePausedUntil = Math.max(queuePausedUntil, Date.now() + waitMs);
            noticeDismissed = false;
            showNotice(t('cooldown', Math.ceil(waitMs / 1000)));
            requeueForCooldown(resp.results || {}, resp.error);
            updatePageMeter();
            return;
          }
          if (resp?.errorKind === 'quota_exhausted') {
            queuePausedUntil = Math.max(queuePausedUntil, Date.now() + 60000);
            noticeDismissed = false;
            showNotice(t('quota'));
            markBatchError(resp?.error || 'quota_exhausted');
            return;
          }
          if (!resp?.results) {
            markBatchError(resp?.error || 'no_response');
            return;
          }
        } else {
          hideNotice();
        }

        const results = resp.results || {};
        for (const it of batch) {
          pendingIds.delete(it.id);
          const verdict = results[it.id] || { error: resp?.error || 'empty_result' };
          if (!verdict.error) autoRetryCounts.delete(it.id);
          verdictById.set(it.id, verdict);
          elementsForId(it.id).forEach(el => renderVerdict(el, it.id, verdict));
          maybeEnqueueDeepCheck(it, verdict);
        }
        updatePageMeter();
      } catch (err) {
        const msg = String(err?.message || err || 'unknown_error');
        if (/context invalidated/i.test(msg)) {
          noticeDismissed = false;
          queuedMap.clear();
          deepQueue.clear();
          clearBatch();
          showNotice(t('reload'));
          return;
        }
        if (/429|rate[\s_-]*limit|RESOURCE_EXHAUSTED/i.test(msg)) {
          const waitMs = 8000;
          queuePausedUntil = Math.max(queuePausedUntil, Date.now() + waitMs);
          requeueForCooldown({}, msg);
          return;
        }
        markBatchError(msg);
      } finally {
        inflightBatches = Math.max(0, inflightBatches - 1);
        if (queuedMap.size > 0 && isChannelActive()) {
          scheduleFlush();
        }
      }
    }

    function maybeEnqueueDeepCheck(item, verdict) {
      const canFetchDetail = typeof adapter.fetchItemDetail === 'function' && Boolean(item?.detailUrl);
      const canAttachVisual = Boolean(adapter.textFirstFeed) && Boolean(item?.imageUrl);
      if (!canFetchDetail && !canAttachVisual) return;
      if (item?.kind !== 'feed') return;
      if (getChannelSettings().deepCheckGrayZone === false) return;
      if (Date.now() < deepPausedUntil) return;
      if (!verdict || verdict.error || verdict.deepChecked || verdict.provider === 'local-rule') return;
      if (deepAttemptedIds.has(item.id) || deepQueue.has(item.id)) return;
      const pct = Number(verdict.pct);
      if (!Number.isFinite(pct) || pct < GRAY_ZONE_MIN || pct > GRAY_ZONE_MAX) return;

      if (deepQueue.size >= DEEP_CHECK_QUEUE_MAX) {
        const oldestKey = deepQueue.keys().next().value;
        if (oldestKey !== undefined) deepQueue.delete(oldestKey);
      }
      deepQueue.set(item.id, item);
      runDeepCheckLoop();
    }

    async function runDeepCheckLoop() {
      if (deepRunning) return;
      deepRunning = true;
      try {
        while (deepQueue.size > 0) {
          if (
            !isChannelActive() ||
            getChannelSettings().deepCheckGrayZone === false ||
            Date.now() < deepPausedUntil
          ) {
            deepQueue.clear();
            break;
          }

          const nextEntry = deepQueue.entries().next().value;
          if (!nextEntry) break;
          const [id, item] = nextEntry;
          deepQueue.delete(id);

          const liveEls = Array.from(elementsForId(id));
          if (deepAttemptedIds.has(id) || liveEls.length === 0) {
            continue;
          }

          let workingItem = item;
          if (!workingItem.imageUrl) {
            const refreshed = adapter.extractItem(liveEls[0], adapter.getPageContext(), getChannelSettings());
            if (refreshed?.imageUrl) {
              workingItem = {
                ...workingItem,
                imageUrl: refreshed.imageUrl,
                hasMedia: Boolean(refreshed.imageUrl)
              };
            }
          }

          const hasDetailFetcher =
            typeof adapter.fetchItemDetail === 'function' && Boolean(workingItem?.detailUrl);
          const hasVisualFallback = Boolean(adapter.textFirstFeed) && Boolean(workingItem?.imageUrl);

          if (hasDetailFetcher) {
            const now = Date.now();
            while (deepFetchTimestamps.length > 0 && now - deepFetchTimestamps[0] >= 60000) {
              deepFetchTimestamps.shift();
            }
            if (deepFetchTimestamps.length >= DEEP_CHECK_MAX_PER_MIN) {
              const waitWindowMs = Math.max(250, 60000 - (now - deepFetchTimestamps[0]) + 100);
              await new Promise(r => setTimeout(r, waitWindowMs));
              if (
                !isChannelActive() ||
                getChannelSettings().deepCheckGrayZone === false ||
                Date.now() < deepPausedUntil ||
                elementsForId(id).length === 0
              ) {
                continue;
              }
            }

            const gap = DEEP_CHECK_MIN_GAP_MS + Math.floor(Math.random() * DEEP_CHECK_JITTER_MS);
            const sinceLast = Date.now() - lastDeepFetchAt;
            if (lastDeepFetchAt > 0 && sinceLast < gap) {
              await new Promise(r => setTimeout(r, gap - sinceLast));
            }

            if (
              !isChannelActive() ||
              getChannelSettings().deepCheckGrayZone === false ||
              Date.now() < deepPausedUntil ||
              elementsForId(id).length === 0
            ) {
              continue;
            }
          }

          const baseVerdict = verdictById.get(id);
          if (!baseVerdict || baseVerdict.error || baseVerdict.deepChecked) {
            continue;
          }

          deepAttemptedIds.add(id);
          if (hasDetailFetcher) {
            lastDeepFetchAt = Date.now();
            deepFetchTimestamps.push(lastDeepFetchAt);
          }

          const recheckingVerdict = { ...baseVerdict, rechecking: true };
          verdictById.set(id, recheckingVerdict);
          elementsForId(id).forEach(el => renderVerdict(el, id, recheckingVerdict));

          let detailExtra = {};
          let hasNewEvidence = false;
          if (hasDetailFetcher) {
            const fetched = await adapter.fetchItemDetail(workingItem);
            if (!fetched?.ok) {
              if (fetched?.blocked) {
                verdictById.set(id, baseVerdict);
                elementsForId(id).forEach(el => renderVerdict(el, id, baseVerdict));
                deepPausedUntil = Date.now() + DEEP_CHECK_PAUSE_MS;
                deepQueue.clear();
                noticeDismissed = false;
                showNotice(
                  t('paused')
                );
                break;
              }
              if (!hasVisualFallback) {
                verdictById.set(id, baseVerdict);
                elementsForId(id).forEach(el => renderVerdict(el, id, baseVerdict));
                continue;
              }
            } else {
              detailExtra = fetched.detail || {};
              hasNewEvidence = true;
            }
          }

          if (!hasNewEvidence && !hasVisualFallback) {
            verdictById.set(id, baseVerdict);
            elementsForId(id).forEach(el => renderVerdict(el, id, baseVerdict));
            continue;
          }

          const enrichedItem = { ...workingItem, ...detailExtra };
          try {
            const resp = await sendMessageWithWatchdog(
              {
                type: 'CLASSIFY_ITEMS',
                payload: {
                  channelId: adapter.channelId,
                  pageContext: adapter.getPageContext(),
                  items: [enrichedItem],
                  deepRecheck: true
                }
              },
              WATCHDOG_FEED_MS
            );
            const upgraded = resp?.ok ? resp?.results?.[id] : null;
            if (upgraded && !upgraded.error && typeof upgraded.pct === 'number') {
              const finalVerdict = { ...upgraded, deepChecked: true };
              verdictById.set(id, finalVerdict);
              elementsForId(id).forEach(el => renderVerdict(el, id, finalVerdict));
              updatePageMeter();
              continue;
            }
          } catch (_) {}

          verdictById.set(id, baseVerdict);
          elementsForId(id).forEach(el => renderVerdict(el, id, baseVerdict));
        }
      } finally {
        deepRunning = false;
        if (
          deepQueue.size > 0 &&
          isChannelActive() &&
          getChannelSettings().deepCheckGrayZone !== false &&
          Date.now() >= deepPausedUntil
        ) {
          runDeepCheckLoop();
        }
      }
    }

    function handleNavigationChange() {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      clearAllDwell();
      queuedMap.clear();
      deepQueue.clear();
      meterDismissed = false;
      updatePageMeter();
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      setTimeout(observeAll, 450);
    }

    function cleanupStaleDom() {
      document.documentElement.classList.remove('aislop-privacy-blur');
      document
        .querySelectorAll('.aislop-backdrop, .aislop-pill, .aislop-notice, .aislop-meter, .aislop-svg-defs')
        .forEach(node => node.remove());
      getAllElements().forEach(el => {
        clearOverlay(el);
        delete el.dataset.aislopObserved;
        delete el.dataset.aislopId;
        delete el.dataset.aislopKind;
        const rn = el.getRootNode();
        if (rn instanceof ShadowRoot) {
          rn.querySelectorAll('.aislop-shadow-css, .aislop-svg-defs').forEach(node => node.remove());
        }
      });
      document.querySelectorAll('[data-aislop-observed], [data-aislop-id]').forEach(el => {
        clearOverlay(el);
        delete el.dataset.aislopObserved;
        delete el.dataset.aislopId;
        delete el.dataset.aislopKind;
      });
    }

    async function start() {
      cleanupStaleDom();
      try {
        setLanguage((await chrome.storage.local.get('uiLanguage')).uiLanguage);
        const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
        if (resp?.ok && resp.settings) {
          settings = resp.settings;
        }
      } catch (_) {}

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) scheduleObserve();
      });

      intersectionObserver = new IntersectionObserver(
        entries => {
          const pageContext = adapter.getPageContext();
          for (const entry of entries) {
            if (entry.isIntersecting) {
              processElement(entry.target, false, pageContext);
            } else if (entry.target.dataset?.aislopId) {
              cancelDwell(entry.target.dataset.aislopId);
            }
          }
        },
        { rootMargin: '180px 0px' }
      );

      const isOwnOverlayNode = node =>
        node?.nodeType === 1 &&
        node.classList &&
        (node.classList.contains('aislop-backdrop') ||
          node.classList.contains('aislop-pill') ||
          node.classList.contains('aislop-notice') ||
          node.classList.contains('aislop-meter') ||
          node.classList.contains('aislop-svg-defs') ||
          node.classList.contains('aislop-shadow-css'));

      mutationObserver = new MutationObserver(mutations => {
        for (const m of mutations) {
          for (const n of m.addedNodes) {
            if (!isOwnOverlayNode(n)) {
              scheduleObserve();
              return;
            }
          }
          for (const n of m.removedNodes) {
            if (!isOwnOverlayNode(n)) {
              scheduleObserve();
              return;
            }
          }
        }
      });

      mutationObserver.observe(document.body, { childList: true, subtree: true });
      setInterval(handleNavigationChange, 800);

      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (changes.uiLanguage) {
          setLanguage(changes.uiLanguage.newValue);
          hideNotice();
          getAllElements().forEach(el => { delete el.dataset.aislopRenderKey; });
          reRenderAllVisible();
        }
        if (changes.aislop_settings?.newValue) {
          const prev = settings;
          settings = changes.aislop_settings.newValue;
          const prevCh = prev.channels?.[adapter.channelId] || {};
          const nextCh = settings.channels?.[adapter.channelId] || {};
          const providerChanged =
            prev.provider !== settings.provider ||
            prev.openaiPreset !== settings.openaiPreset ||
            prev.apiKeyOpenai !== settings.apiKeyOpenai ||
            prev.modelOpenai !== settings.modelOpenai ||
            prev.endpointOpenai !== settings.endpointOpenai ||
            prev.apiKeyGemini !== settings.apiKeyGemini ||
            prev.apiKeyJev !== settings.apiKeyJev;

          if (providerChanged) {
            clearAllDwell();
            verdictById.clear();
            stampedOnceIds.clear();
            deepQueue.clear();
            deepAttemptedIds.clear();
            autoRetryCounts.clear();
            queuePausedUntil = 0;
            hideNotice();
            noticeDismissed = false;
          }

          reRenderAllVisible();

          const channelOptionChanged = JSON.stringify(prevCh) !== JSON.stringify(nextCh);
          if (providerChanged || (!prev.enabled && settings.enabled) || channelOptionChanged) {
            observeAll();
          }
        }
        if (changes.aislop_cache && Object.keys(changes.aislop_cache.newValue || {}).length === 0) {
          clearAllDwell();
          verdictById.clear();
          stampedOnceIds.clear();
          deepQueue.clear();
          deepAttemptedIds.clear();
          autoRetryCounts.clear();
          queuePausedUntil = 0;
          reRenderAllVisible();
        }
      });

      syncPrivacyBlur();
      observeAll();
    }

    start();
  }

  window.AiSlopEngine = { registerChannel };
})();
