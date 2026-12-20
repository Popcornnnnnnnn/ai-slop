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
  els.todayTokenTag.textContent = `今日 ${formatTokenCount(today.inputTokens)} tok`;

  const remainingMs = Number(quota?.rateLimitRemainingMs ?? 0);
  const errKind = quota?.lastErrorKind || lastCall?.errorKind;
  if (!hasActiveApiKey(currentSettings)) {
    els.quotaStatus.textContent = '本地基础模式运行中（免 Key 已拦截广告/带货）· 填上方免费 Key 解锁 AI 识别';
    els.quotaStatus.className = 'quota-status ok';
  } else if (errKind === 'quota_exhausted') {
    els.quotaStatus.textContent = '每日/账户配额已达上限：请点下方查看平台用量与额度';
    els.quotaStatus.className = 'quota-status err';
  } else if (remainingMs > 0) {
    els.quotaStatus.textContent = `触发频控 (429)，已自动冷却排队，约 ${Math.ceil(remainingMs / 1000)}s 后继续`;
    els.quotaStatus.className = 'quota-status warn';
  } else if (errKind === 'auth_error') {
    els.quotaStatus.textContent = 'API Key 鉴权失败 (401/403)，请检查上方 Key 是否有效';
    els.quotaStatus.className = 'quota-status err';
  } else if (lastCall && !lastCall.ok && lastCall.error) {
    els.quotaStatus.textContent = `最近请求异常 (${errKind || 'error'})：${lastCall.error.slice(0, 70)}`;
    els.quotaStatus.className = 'quota-status warn';
  } else if ((today.requests ?? 0) > 0) {
    els.quotaStatus.textContent = '状态正常 · 并发≤2 / 视口防抖 / 文本先行省流';
    els.quotaStatus.className = 'quota-status ok';
  } else {
    els.quotaStatus.textContent = '状态正常 · 已启用全局并发与 429 自动排队保护';
    els.quotaStatus.className = 'quota-status ok';
  }

  const byCh = stats.byChannel || {};
  const visible = selectVisibleChannels(activeChannelId, showAllChannels);
  if (!showAllChannels && activeChannelId && getChannel(activeChannelId)) {
    const ch = visible[0];
    const c = byCh[ch.id] || { scanned: 0, flagged: 0 };
    els.channelStats.textContent = `${ch.shortName} 盖章/判别：${c.flagged}/${c.scanned}`;
    return;
  }
  const parts = visible.map(ch => {
    const c = byCh[ch.id] || { scanned: 0, flagged: 0 };
    return `${ch.shortName}: ${c.flagged}/${c.scanned}`;
  });
  els.channelStats.textContent = `分渠道盖章/判别：${parts.join(' · ')}`;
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
    els.keyLabel.textContent = presetId === 'custom' ? 'API Key / Bearer Token' : `${preset.name.split('（')[0]} API Key`;
    if (preset.keyUrl) {
      els.keyHelpLink.hidden = false;
      els.keyHelpLink.textContent = '免费领 Key ↗';
      els.keyHelpLink.href = preset.keyUrl;
    } else {
      els.keyHelpLink.hidden = true;
    }
    if (els.keyTip) {
      els.keyTip.textContent = '国内免翻墙直连：不填 Key 也能拦截广告/带货；填免费 Key 解锁 AI 识别软广与标题党。';
    }
    els.apiKey.placeholder = preset.keyPlaceholder || 'sk-...';
    els.apiKey.value = currentSettings.apiKeyOpenai || '';
    els.modelName.value = currentSettings.modelOpenai || preset.model;
    if (els.endpointUrl) els.endpointUrl.value = currentSettings.endpointOpenai || preset.endpoint;
    els.costHint.textContent = preset.costHint;
    els.usageLink.textContent = preset.usageUrl ? '平台用量 ↗' : 'GitHub 帮助 ↗';
    els.usageLink.href = preset.usageUrl || 'https://github.com/Popcornnnnnnnn/ai-slop';
    els.billingLink.textContent = preset.billingUrl ? '管理 Key ↗' : '隐私说明 ↗';
    els.billingLink.href = preset.billingUrl || 'https://github.com/Popcornnnnnnnn/ai-slop/blob/main/PRIVACY.md';
  } else if (provider === 'gemini') {
    els.keyLabel.textContent = 'Google AI Studio API Key';
    els.keyHelpLink.hidden = false;
    els.keyHelpLink.textContent = '创建/复制 Key ↗';
    els.keyHelpLink.href = 'https://aistudio.google.com/apikey';
    if (els.keyTip) {
      els.keyTip.textContent = '海外 / 科学上网推荐：支持多模态封面联判，决策概率精准。';
    }
    els.apiKey.placeholder = 'AIza...';
    els.apiKey.value = currentSettings.apiKeyGemini || '';
    els.modelName.value = currentSettings.modelGemini || 'gemini-decision-1';
    els.costHint.textContent = '免费层可用 / 输出 $0';
    els.usageLink.textContent = 'AI Studio 用量 ↗';
    els.usageLink.href = 'https://aistudio.google.com/usage';
    els.billingLink.textContent = '账单 / Credits ↗';
    els.billingLink.href = 'https://aistudio.google.com/billing';
  } else {
    els.keyLabel.textContent = 'TypeSafe Jev API Key';
    els.keyHelpLink.hidden = false;
    els.keyHelpLink.textContent = '获取 Key ↗';
    els.keyHelpLink.href = 'https://console.typesafe.ai/keys';
    if (els.keyTip) {
      els.keyTip.textContent = 'TypeSafe SystemOne 决策接口，填入 Key 后仅存本地浏览器。';
    }
    els.apiKey.placeholder = 'ts_...';
    els.apiKey.value = currentSettings.apiKeyJev || '';
    els.modelName.value = currentSettings.modelJev || 'jev-latest';
    els.costHint.textContent = 'api.typesafe.ai';
    els.usageLink.textContent = 'TypeSafe 控制台 ↗';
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
    els.channelSectionTitle.textContent = `当前站点设置（${visible[0].shortName}）`;
    els.channelCountTag.hidden = true;
    els.toggleAllChannelsBtn.hidden = false;
    els.toggleAllChannelsBtn.textContent = `全部平台 (${all.length})`;
  } else if (activeChannel) {
    els.channelSectionTitle.textContent = '已接入渠道（共享同一份 Key）';
    els.channelCountTag.hidden = true;
    els.toggleAllChannelsBtn.hidden = false;
    els.toggleAllChannelsBtn.textContent = `仅看${activeChannel.shortName}`;
  } else {
    els.channelSectionTitle.textContent = '已接入渠道（共享同一份 Key）';
    els.channelCountTag.hidden = false;
    els.channelCountTag.textContent = `${all.length} 个平台`;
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
    nameEl.textContent = ch.name;
    nameWrap.appendChild(nameEl);
    if (ch.id === activeChannelId) {
      const tag = document.createElement('span');
      tag.className = 'cur-tag';
      tag.textContent = '当前站点';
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
      await saveSettings(`${ch.shortName} 已${swInput.checked ? '开启' : '暂停'}`);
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
          await saveSettings(`${ch.shortName} 选项已更新`);
        });
        lbl.appendChild(cb);
        lbl.appendChild(document.createTextNode(opt.label));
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

async function saveSettings(note = '已保存，页面立即生效') {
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
    setStatus(`保存失败: ${resp?.error || 'unknown'}`, 'err');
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
    setStatus(`已切换预设：${preset.name.split('（')[0]}`);
  });
}

els.styleBtns.forEach(btn => {
  btn.addEventListener('click', async () => {
    currentSettings.overlayStyle = btn.dataset.style || 'red-x';
    els.styleBtns.forEach(b => b.classList.toggle('active', b === btn));
    await saveSettings('显示样式已切换');
  });
});

els.threshold.addEventListener('input', () => {
  els.thresholdVal.textContent = `${els.threshold.value}%`;
});
els.threshold.addEventListener('change', () => saveSettings('阈值已更新'));

[els.enabled, els.hideHumanBadge, els.showMeter, els.stampSound, els.privacyBlur].forEach(el => {
  el.addEventListener('change', () => saveSettings('设置已更新'));
});

els.saveBtn.addEventListener('click', () => saveSettings());

els.pingBtn.addEventListener('click', async () => {
  readInputsIntoSettings();
  if (currentSettings.provider === 'openai' && currentSettings.apiKeyOpenai) {
    await ensureCustomEndpointPermission(currentSettings.endpointOpenai);
  }
  els.pingBtn.disabled = true;
  setStatus(currentSettings.provider === 'openai' ? '正在测试国内直连接口…' : '正在连接 Decisions API…');
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'PING_PROVIDER',
      settings: currentSettings
    });
    if (res?.ok) {
      await saveSettings('');
      setStatus(
        `连接成功 (${res.latencyMs}ms · ${res.model} · 输入 ${res.inputTokens} tok · 输出 ${res.outputTokens})`,
        'ok'
      );
    } else {
      setStatus(`连接失败: ${res?.error || '请检查 API Key'}`, 'err');
    }
  } finally {
    els.pingBtn.disabled = false;
  }
});

els.clearCacheBtn.addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
  if (resp?.ok) {
    updateStats(resp.stats, resp.quota, null);
    setStatus('已清空本地缓存与统计', 'ok');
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
        setStatus('站点访问权限已授予，刷新页面即可生效', 'ok');
      } else {
        setStatus('未授予站点访问权限，请在浏览器扩展设置中开启', 'err');
      }
    } catch (err) {
      setStatus(`权限请求失败: ${err?.message || err}`, 'err');
    }
  });
}

(async () => {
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
        setStatus(`最近请求: ${resp.lastCall.latencyMs}ms · ${resp.lastCall.inputTokens} tok`, 'ok');
      } else if (resp.lastCall.error) {
        setStatus(`最近报错: ${resp.lastCall.error}`, 'err');
      }
    }
  }

  setInterval(refreshLiveStats, 2500);
})();
