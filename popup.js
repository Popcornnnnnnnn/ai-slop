import {
  detectChannelFromUrl,
  getChannel,
  listChannels,
  selectVisibleChannels
} from './core/channel-registry.js';
import {
  DEFAULT_SETTINGS,
  OPENAI_DEFAULT_PRESET,
  OPENAI_PRESETS,
  hasActiveApiKey,
  normalizeSettings
} from './core/decision-api.js';

const { t, setLanguage, errorText } = globalThis.SlopI18n;
const language = document.getElementById('language');

function localize() {
  document.documentElement.lang = setLanguage(language.value);
  language.setAttribute('aria-label', t('language'));
  const english = document.documentElement.lang === 'en';
  const tabs = document.querySelector('.tabs');
  const compatible = tabs.querySelector('[data-provider="openai"]');
  const custom = els.openaiPreset.querySelector('[value="custom"]');
  if (english) {
    tabs.append(compatible);
    els.openaiPreset.prepend(custom);
  } else {
    tabs.prepend(compatible);
    els.openaiPreset.append(custom);
  }
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-title]').forEach(el => { el.title = t(el.dataset.title); });
  document.querySelectorAll('[data-placeholder]').forEach(el => { el.placeholder = t(el.dataset.placeholder); });
}

language.addEventListener('change', async () => {
  // Preserve unsaved edits verbatim while refreshing translated labels.
  const inputs = [els.apiKey, els.modelName, els.endpointUrl];
  const values = inputs.map(input => input.value);
  localize();
  syncProviderUI();
  renderChannelsUI();
  inputs.forEach((input, index) => { input.value = values[index]; });
  updateStats(lastStats || {});
  setStatus('');
  await chrome.storage.local.set({ uiLanguage: language.value });
});

const els = {
  enabled: document.getElementById('enabled'),
  localModeBadge: document.getElementById('localModeBadge'),
  providerBtns: Array.from(document.querySelectorAll('.tab-btn')),
  presetGroup: document.getElementById('presetGroup'),
  openaiPreset: document.getElementById('openaiPreset'),
  keyLabel: document.getElementById('keyLabel'),
  keyHelpLink: document.getElementById('keyHelpLink'),
  keyTip: document.getElementById('keyTip'),
  apiKey: document.getElementById('apiKey'),
  modelName: document.getElementById('modelName'),
  endpointGroup: document.getElementById('endpointGroup'),
  endpointUrl: document.getElementById('endpointUrl'),
  costHint: document.getElementById('costHint'),
  saveBtn: document.getElementById('saveBtn'),
  pingBtn: document.getElementById('pingBtn'),
  pingStatus: document.getElementById('pingStatus'),
  channelSectionTitle: document.getElementById('channelSectionTitle'),
  channelCountTag: document.getElementById('channelCountTag'),
  toggleAllChannelsBtn: document.getElementById('toggleAllChannelsBtn'),
  channelList: document.getElementById('channelList'),
  threshold: document.getElementById('threshold'),
  thresholdVal: document.getElementById('thresholdVal'),
  styleBtns: Array.from(document.querySelectorAll('.pill-btn')),
  hideHumanBadge: document.getElementById('hideHumanBadge'),
  showMeter: document.getElementById('showMeter'),
  stampSound: document.getElementById('stampSound'),
  privacyBlur: document.getElementById('privacyBlur'),
  statScanned: document.getElementById('statScanned'),
  statFlagged: document.getElementById('statFlagged'),
  statTokens: document.getElementById('statTokens'),
  channelStats: document.getElementById('channelStats'),
  todayTokenTag: document.getElementById('todayTokenTag'),
  statRpm: document.getElementById('statRpm'),
  statTodayReq: document.getElementById('statTodayReq'),
  statRateLimits: document.getElementById('statRateLimits'),
  quotaStatus: document.getElementById('quotaStatus'),
  usageLink: document.getElementById('usageLink'),
  billingLink: document.getElementById('billingLink'),
  clearCacheBtn: document.getElementById('clearCacheBtn'),
  permBanner: document.getElementById('permBanner'),
  grantPermBtn: document.getElementById('grantPermBtn')
};

let currentSettings = normalizeSettings(DEFAULT_SETTINGS);
let activeChannelId = null;
let showAllChannels = false;
let lastStats = null;
let lastQuota = null;
let lastCallState = null;

function formatTokenCount(n) {
  const tok = Number(n ?? 0);
  if (tok >= 1000000) return `${(tok / 1000000).toFixed(2)}M`;
  if (tok >= 1000) return `${(tok / 1000).toFixed(1)}k`;
  return String(tok);
}

function setStatus(text, kind = '') {
  els.pingStatus.textContent = text;
  els.pingStatus.className = `status-line ${kind}`.trim();
}

function updateStats(stats = {}, quota = lastQuota, lastCall = lastCallState) {
  lastStats = stats;
  lastQuota = quota;
  lastCallState = lastCall;
  const total = stats.total || {};
  els.statScanned.textContent = String(total.scanned ?? 0);
  els.statFlagged.textContent = String(total.flagged ?? 0);
  els.statTokens.textContent = formatTokenCount(total.inputTokens);

  const today = quota?.today || stats.today || {};
  els.statRpm.textContent = String(quota?.rpm ?? 0);
  els.statTodayReq.textContent = String(today.requests ?? 0);
  const rl = Number(today.rateLimits ?? 0);
  els.statRateLimits.textContent = String(rl);
  els.statRateLimits.className = rl > 0 ? 'stat-num red' : 'stat-num';
  els.todayTokenTag.textContent = t('today', formatTokenCount(today.inputTokens));

  const remainingMs = Number(quota?.rateLimitRemainingMs ?? 0);
  const errKind = quota?.lastErrorKind || lastCall?.errorKind;
  if (!hasActiveApiKey(currentSettings)) {
    els.quotaStatus.textContent = t('localStatus');
    els.quotaStatus.className = 'quota-status ok';
  } else if (errKind === 'quota_exhausted') {
    els.quotaStatus.textContent = t('exhausted');
    els.quotaStatus.className = 'quota-status err';
  } else if (remainingMs > 0) {
    els.quotaStatus.textContent = t('wait', Math.ceil(remainingMs / 1000));
    els.quotaStatus.className = 'quota-status warn';
  } else if (errKind === 'auth_error') {
    els.quotaStatus.textContent = t('auth');
    els.quotaStatus.className = 'quota-status err';
  } else if (lastCall && !lastCall.ok && lastCall.error) {
    els.quotaStatus.textContent = t('failed', errorText(lastCall.error));
    els.quotaStatus.className = 'quota-status warn';
  } else if ((today.requests ?? 0) > 0) {
    els.quotaStatus.textContent = t('normal');
    els.quotaStatus.className = 'quota-status ok';
  } else {
    els.quotaStatus.textContent = t('protected');
    els.quotaStatus.className = 'quota-status ok';
  }

  const byCh = stats.byChannel || {};
  const visible = selectVisibleChannels(activeChannelId, showAllChannels);
  if (!showAllChannels && activeChannelId && getChannel(activeChannelId)) {
    const ch = visible[0];
    const c = byCh[ch.id] || { scanned: 0, flagged: 0 };
    els.channelStats.textContent = t('stats', t(ch.id + 'Short'), c.flagged, c.scanned);
    return;
  }
  const parts = visible.map(ch => {
    const c = byCh[ch.id] || { scanned: 0, flagged: 0 };
    return `${t(ch.id + 'Short')}: ${c.flagged}/${c.scanned}`;
  });
  els.channelStats.textContent = t('bySite', parts.join(' · '));
}

function syncLocalModeBadge() {
  if (!els.localModeBadge) return;
  els.localModeBadge.hidden = hasActiveApiKey(currentSettings);
}

function syncProviderUI() {
  const provider = currentSettings.provider;
  els.providerBtns.forEach(b => {
    b.classList.toggle('active', b.dataset.provider === provider);
  });
  const isOpenai = provider === 'openai';
  if (els.presetGroup) els.presetGroup.hidden = !isOpenai;
  if (els.endpointGroup) els.endpointGroup.hidden = !isOpenai;

  if (isOpenai) {
    const presetId = OPENAI_PRESETS[currentSettings.openaiPreset]
      ? currentSettings.openaiPreset
      : OPENAI_DEFAULT_PRESET;
    const preset = OPENAI_PRESETS[presetId];
    if (els.openaiPreset) els.openaiPreset.value = presetId;
    els.keyLabel.textContent = presetId === 'custom' ? 'API Key / Bearer Token' : `${t(presetId).split(/[（(]/)[0].trim()} API Key`;
    if (preset.keyUrl) {
      els.keyHelpLink.hidden = false;
      els.keyHelpLink.textContent = t('freeKey');
      els.keyHelpLink.href = preset.keyUrl;
    } else {
      els.keyHelpLink.hidden = true;
    }
    if (els.keyTip) {
      els.keyTip.textContent = t('openHint');
    }
    els.apiKey.placeholder = presetId === 'custom' ? t('customPlaceholder') : presetId === 'zhipu' ? t('placeholder') : preset.keyPlaceholder;
    els.apiKey.value = currentSettings.apiKeyOpenai || '';
    els.modelName.value = currentSettings.modelOpenai || preset.model;
    if (els.endpointUrl) els.endpointUrl.value = currentSettings.endpointOpenai || preset.endpoint;
    els.costHint.textContent = t(presetId + 'Cost');
    els.usageLink.textContent = preset.usageUrl ? t('platform') : t('help');
    els.usageLink.href = preset.usageUrl || 'https://github.com/Popcornnnnnnnn/ai-slop';
    els.billingLink.textContent = preset.billingUrl ? t('manage') : t('privacy');
    els.billingLink.href = preset.billingUrl || 'https://github.com/Popcornnnnnnnn/ai-slop/blob/main/PRIVACY.md';
  } else if (provider === 'gemini') {
    els.keyLabel.textContent = 'Google AI Studio API Key';
    els.keyHelpLink.hidden = false;
    els.keyHelpLink.textContent = t('create');
    els.keyHelpLink.href = 'https://aistudio.google.com/apikey';
    if (els.keyTip) {
      els.keyTip.textContent = t('geminiHint');
    }
    els.apiKey.placeholder = 'AIza...';
    els.apiKey.value = currentSettings.apiKeyGemini || '';
    els.modelName.value = currentSettings.modelGemini || 'gemini-decision-1';
    els.costHint.textContent = t('free');
    els.usageLink.textContent = t('aiUsage');
    els.usageLink.href = 'https://aistudio.google.com/usage';
    els.billingLink.textContent = t('billing');
    els.billingLink.href = 'https://aistudio.google.com/billing';
  } else {
    els.keyLabel.textContent = 'TypeSafe Jev API Key';
    els.keyHelpLink.hidden = false;
    els.keyHelpLink.textContent = t('getKey');
    els.keyHelpLink.href = 'https://console.typesafe.ai/keys';
    if (els.keyTip) {
      els.keyTip.textContent = t('jevHint');
    }
    els.apiKey.placeholder = 'ts_...';
    els.apiKey.value = currentSettings.apiKeyJev || '';
    els.modelName.value = currentSettings.modelJev || 'jev-latest';
    els.costHint.textContent = 'api.typesafe.ai';
    els.usageLink.textContent = t('console');
    els.usageLink.href = 'https://console.typesafe.ai/';
    els.billingLink.textContent = 'TypeSafe Keys ↗';
    els.billingLink.href = 'https://console.typesafe.ai/keys';
  }
  syncLocalModeBadge();
}

function renderChannelsUI() {
  const all = listChannels();
  const visible = selectVisibleChannels(activeChannelId, showAllChannels);
  const activeChannel = activeChannelId ? getChannel(activeChannelId) : null;

  if (activeChannel && !showAllChannels) {
    els.channelSectionTitle.textContent = t('current', t(visible[0].id + 'Short'));
    els.channelCountTag.hidden = true;
    els.toggleAllChannelsBtn.hidden = false;
    els.toggleAllChannelsBtn.textContent = t('all', all.length);
  } else if (activeChannel) {
    els.channelSectionTitle.textContent = t('sites');
    els.channelCountTag.hidden = true;
    els.toggleAllChannelsBtn.hidden = false;
    els.toggleAllChannelsBtn.textContent = t('only', t(activeChannel.id + 'Short'));
  } else {
    els.channelSectionTitle.textContent = t('sites');
    els.channelCountTag.hidden = false;
    els.channelCountTag.textContent = t('count', all.length);
    els.toggleAllChannelsBtn.hidden = true;
  }

  els.channelList.innerHTML = '';

  for (const ch of visible) {
    const cfg = currentSettings.channels?.[ch.id] || { enabled: true };
    const card = document.createElement('div');
    card.className = 'channel-item';
    if (ch.id === activeChannelId) card.classList.add('is-current');
    if (cfg.enabled === false) card.classList.add('disabled');

    const head = document.createElement('div');
    head.className = 'channel-head';

    const nameWrap = document.createElement('div');
    nameWrap.className = 'channel-name-wrap';
    const nameEl = document.createElement('span');
    nameEl.className = 'channel-name';
    nameEl.textContent = t(ch.id);
    nameWrap.appendChild(nameEl);
    if (ch.id === activeChannelId) {
      const tag = document.createElement('span');
      tag.className = 'cur-tag';
      tag.textContent = t('active');
      nameWrap.appendChild(tag);
    }

    const swLabel = document.createElement('label');
    swLabel.className = 'switch sm';
    const swInput = document.createElement('input');
    swInput.type = 'checkbox';
    swInput.checked = cfg.enabled !== false;
    swInput.addEventListener('change', async () => {
      currentSettings.channels[ch.id].enabled = swInput.checked;
      card.classList.toggle('disabled', !swInput.checked);
      await saveSettings(t('state', t(ch.id + 'Short'), swInput.checked ? t('on') : t('off')));
    });
    const swSlider = document.createElement('span');
    swSlider.className = 'slider-toggle';
    swLabel.appendChild(swInput);
    swLabel.appendChild(swSlider);

    head.appendChild(nameWrap);
    head.appendChild(swLabel);
    card.appendChild(head);

    if (Array.isArray(ch.options) && ch.options.length > 0) {
      const optsBox = document.createElement('div');
      optsBox.className = 'channel-opts';
      for (const opt of ch.options) {
        const lbl = document.createElement('label');
        lbl.className = 'check-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = cfg[opt.key] !== undefined ? Boolean(cfg[opt.key]) : Boolean(opt.default);
        cb.addEventListener('change', async () => {
          currentSettings.channels[ch.id][opt.key] = cb.checked;
          await saveSettings(t('updated', t(ch.id + 'Short')));
        });
        lbl.appendChild(cb);
        lbl.appendChild(document.createTextNode(t(ch.id + '_' + opt.key)));
        optsBox.appendChild(lbl);
      }
      card.appendChild(optsBox);
    }

    els.channelList.appendChild(card);
  }
}

function syncFormFromSettings() {
  els.enabled.checked = Boolean(currentSettings.enabled);
  els.threshold.value = String(currentSettings.threshold || 65);
  els.thresholdVal.textContent = `${els.threshold.value}%`;
  els.styleBtns.forEach(b => {
    b.classList.toggle('active', b.dataset.style === (currentSettings.overlayStyle || 'red-x'));
  });
  els.hideHumanBadge.checked = Boolean(currentSettings.hideHumanBadge);
  els.showMeter.checked = currentSettings.showMeter !== false;
  els.stampSound.checked = Boolean(currentSettings.stampSound);
  els.privacyBlur.checked = Boolean(currentSettings.privacyBlur);
  syncProviderUI();
  renderChannelsUI();
}

function readInputsIntoSettings() {
  if (currentSettings.provider === 'openai') {
    const presetId = OPENAI_PRESETS[els.openaiPreset?.value] ? els.openaiPreset.value : OPENAI_DEFAULT_PRESET;
    const preset = OPENAI_PRESETS[presetId];
    currentSettings.openaiPreset = presetId;
    currentSettings.apiKeyOpenai = els.apiKey.value.trim();
    currentSettings.modelOpenai = els.modelName.value.trim() || preset.model;
    currentSettings.endpointOpenai = (els.endpointUrl?.value || '').trim() || preset.endpoint;
  } else if (currentSettings.provider === 'gemini') {
    currentSettings.apiKeyGemini = els.apiKey.value.trim();
    currentSettings.modelGemini = els.modelName.value.trim() || 'gemini-decision-1';
  } else {
    currentSettings.apiKeyJev = els.apiKey.value.trim();
    currentSettings.modelJev = els.modelName.value.trim() || 'jev-latest';
  }
  currentSettings.enabled = els.enabled.checked;
  currentSettings.threshold = Number(els.threshold.value) || 65;
  currentSettings.hideHumanBadge = els.hideHumanBadge.checked;
  currentSettings.showMeter = els.showMeter.checked;
  currentSettings.stampSound = els.stampSound.checked;
  currentSettings.privacyBlur = els.privacyBlur.checked;
}

async function ensureCustomEndpointPermission(endpointUrl) {
  if (!endpointUrl || !chrome.permissions?.contains || !chrome.permissions?.request) return true;
  try {
    const u = new URL(endpointUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const originPattern = `${u.origin}/*`;
    const already = await chrome.permissions.contains({ origins: [originPattern] });
    if (already) return true;
    return await chrome.permissions.request({ origins: [originPattern] });
  } catch (_) {
    return true;
  }
}

async function saveSettings(note = t('saved')) {
  readInputsIntoSettings();
  if (currentSettings.provider === 'openai' && currentSettings.apiKeyOpenai) {
    await ensureCustomEndpointPermission(currentSettings.endpointOpenai);
  }
  const resp = await chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    settings: currentSettings
  });
  if (resp?.ok) {
    currentSettings = resp.settings;
    syncLocalModeBadge();
    if (lastStats) updateStats(lastStats, lastQuota, lastCallState);
    if (note) setStatus(note, 'ok');
  } else {
    setStatus(t('saveFailed', errorText(resp?.error)), 'err');
  }
}

els.providerBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    readInputsIntoSettings();
    const next = btn.dataset.provider;
    currentSettings.provider = ['openai', 'gemini', 'jev'].includes(next) ? next : 'openai';
    syncProviderUI();
    if (lastStats) updateStats(lastStats, lastQuota, lastCallState);
    setStatus('');
  });
});

if (els.openaiPreset) {
  els.openaiPreset.addEventListener('change', () => {
    const presetId = OPENAI_PRESETS[els.openaiPreset.value] ? els.openaiPreset.value : OPENAI_DEFAULT_PRESET;
    const preset = OPENAI_PRESETS[presetId];
    currentSettings.openaiPreset = presetId;
    currentSettings.modelOpenai = preset.model;
    currentSettings.endpointOpenai = preset.endpoint;
    syncProviderUI();
    setStatus(t('switched', t(presetId).split(/[（(]/)[0].trim()));
  });
}

els.styleBtns.forEach(btn => {
  btn.addEventListener('click', async () => {
    currentSettings.overlayStyle = btn.dataset.style || 'red-x';
    els.styleBtns.forEach(b => b.classList.toggle('active', b === btn));
    await saveSettings(t('styleChanged'));
  });
});

els.threshold.addEventListener('input', () => {
  els.thresholdVal.textContent = `${els.threshold.value}%`;
});
els.threshold.addEventListener('change', () => saveSettings(t('thresholdChanged')));

[els.enabled, els.hideHumanBadge, els.showMeter, els.stampSound, els.privacyBlur].forEach(el => {
  el.addEventListener('change', () => saveSettings(t('settingsChanged')));
});

els.saveBtn.addEventListener('click', () => saveSettings());

els.pingBtn.addEventListener('click', async () => {
  readInputsIntoSettings();
  if (currentSettings.provider === 'openai' && currentSettings.apiKeyOpenai) {
    await ensureCustomEndpointPermission(currentSettings.endpointOpenai);
  }
  els.pingBtn.disabled = true;
  setStatus(currentSettings.provider === 'openai' ? t('testing') : t('connecting'));
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'PING_PROVIDER',
      settings: currentSettings
    });
    if (res?.ok) {
      await saveSettings('');
      setStatus(
        t('success', res.latencyMs, res.model, res.inputTokens, res.outputTokens),
        'ok'
      );
    } else {
      setStatus(t('connectionFailed', res?.error ? errorText(res.error) : t('checkKey')), 'err');
    }
  } finally {
    els.pingBtn.disabled = false;
  }
});

els.clearCacheBtn.addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
  if (resp?.ok) {
    updateStats(resp.stats, resp.quota, null);
    setStatus(t('cleared'), 'ok');
  }
});

els.toggleAllChannelsBtn.addEventListener('click', () => {
  showAllChannels = !showAllChannels;
  renderChannelsUI();
  if (lastStats) updateStats(lastStats, lastQuota, lastCallState);
});

async function refreshLiveStats() {
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (resp?.ok) {
      updateStats(resp.stats, resp.quota, resp.lastCall);
    }
  } catch (_) {}
}

async function checkHostPermissions() {
  if (!els.permBanner || !chrome.permissions?.contains) return;
  try {
    const manifest = chrome.runtime.getManifest?.() || {};
    const origins = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
    if (origins.length === 0) return;
    const granted = await chrome.permissions.contains({ origins });
    els.permBanner.hidden = Boolean(granted);
  } catch (_) {
    els.permBanner.hidden = true;
  }
}

if (els.grantPermBtn) {
  els.grantPermBtn.addEventListener('click', async () => {
    if (!chrome.permissions?.request) return;
    const manifest = chrome.runtime.getManifest?.() || {};
    const origins = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
    if (origins.length === 0) return;
    try {
      const ok = await chrome.permissions.request({ origins });
      if (ok) {
        els.permBanner.hidden = true;
        setStatus(t('granted'), 'ok');
      } else {
        setStatus(t('denied'), 'err');
      }
    } catch (err) {
      setStatus(t('permissionFailed', errorText(err?.message || err)), 'err');
    }
  });
}

(async () => {
  language.value = (await chrome.storage.local.get('uiLanguage')).uiLanguage || 'auto';
  localize();
  await checkHostPermissions();
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeChannelId = detectChannelFromUrl(tabs?.[0]?.url || '');
  } catch (_) {}

  const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
  if (resp?.ok) {
    currentSettings = normalizeSettings(resp.settings);
    syncFormFromSettings();
    updateStats(resp.stats, resp.quota, resp.lastCall);
    if (resp.lastCall && !els.pingStatus.textContent.trim()) {
      if (resp.lastCall.ok) {
        setStatus(t('last', resp.lastCall.latencyMs, resp.lastCall.inputTokens), 'ok');
      } else if (resp.lastCall.error) {
        setStatus(t('lastError', errorText(resp.lastCall.error)), 'err');
      }
    }
  }

  setInterval(refreshLiveStats, 2500);
})();
