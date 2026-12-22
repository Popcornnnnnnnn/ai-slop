import '../core/i18n.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  CHANNELS,
  detectChannelFromUrl,
  getChannel,
  listChannels,
  selectVisibleChannels
} from '../core/channel-registry.js';
import {
  DEFAULT_SETTINGS,
  FEED_BATCH_SIZE,
  OPENAI_DEFAULT_PRESET,
  OPENAI_PRESETS,
  THREAD_BATCH_SIZE,
  classifyApiError,
  classifyThread,
  hasActiveApiKey,
  mergeLocalDefaults,
  normalizeSettings,
  parseOpenAIJsonContent,
  pingProvider,
  resetApiPause
} from '../core/decision-api.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(body);
    },
    async json() {
      return body;
    }
  };
}

test('channel registry resolves hosts and defaults accurately', () => {
  const channels = listChannels();
  assert.ok(channels.length >= 3);
  assert.equal(detectChannelFromUrl('https://x.com/jackluos3lpo/status/123'), 'x');
  assert.equal(detectChannelFromUrl('https://mobile.twitter.com/home'), 'x');
  assert.equal(detectChannelFromUrl('https://www.xiaohongshu.com/explore/6b18ca59'), 'xiaohongshu');
  assert.equal(detectChannelFromUrl('https://xiaohongshu.com/discovery/item/123'), 'xiaohongshu');
  assert.equal(detectChannelFromUrl('https://www.bilibili.com/video/BV1VYCczQEne'), 'bilibili');
  assert.equal(detectChannelFromUrl('https://search.bilibili.com/all?keyword=Mac'), 'bilibili');
  assert.equal(detectChannelFromUrl('https://example.com'), null);

  assert.deepEqual(selectVisibleChannels('xiaohongshu', false).map(c => c.id), ['xiaohongshu']);
  assert.deepEqual(selectVisibleChannels('bilibili', false).map(c => c.id), ['bilibili']);
  assert.deepEqual(selectVisibleChannels('x', false).map(c => c.id), ['x']);
  assert.deepEqual(
    selectVisibleChannels('xiaohongshu', true).map(c => c.id),
    ['x', 'xiaohongshu', 'bilibili']
  );
  assert.deepEqual(
    selectVisibleChannels(null, false).map(c => c.id),
    ['x', 'xiaohongshu', 'bilibili']
  );

  const defaults = normalizeSettings({});
  assert.equal(defaults.channels.x.scanFeed, true);
  assert.equal(defaults.channels.x.deepCheckGrayZone, true);
  assert.equal(defaults.channels.x.scanReplies, true);
  assert.equal(CHANNELS.x.feedImageStrategy, 'text_first');
  assert.equal(CHANNELS.xiaohongshu.feedImageStrategy, 'cover_first');
  assert.equal(CHANNELS.bilibili.feedImageStrategy, 'text_first');
  for (const ch of channels) {
    assert.match(ch.feedPromptInstructions, /高质量\s*AI|高诚意\s*AI|高投入高价值/);
    assert.match(ch.promptInstructions, /AI/);
  }
  assert.equal(defaults.channels.xiaohongshu.scanFeed, true);
  assert.equal(defaults.channels.xiaohongshu.deepCheckGrayZone, true);
  assert.equal(defaults.channels.bilibili.scanFeed, true);
  assert.equal(defaults.channels.bilibili.scanComments, true);
  assert.equal(defaults.channels.bilibili.deepCheckGrayZone, true);
  assert.equal(defaults.showMeter, true);
  assert.equal(defaults.stampSound, false);
  assert.equal(defaults.privacyBlur, false);

  const visualCustom = normalizeSettings({ showMeter: false, stampSound: true, privacyBlur: true });
  assert.equal(visualCustom.showMeter, false);
  assert.equal(visualCustom.stampSound, true);
  assert.equal(visualCustom.privacyBlur, true);

  const enrichedStr = getChannel('xiaohongshu').formatItem(
    {
      kind: 'feed',
      authorName: 'A',
      likes: '10',
      text: '外网爆火的AI图',
      hasMedia: true,
      imageData: { data: 'abc', mimeType: 'image/png' },
      detailText: '完整正文内容',
      tags: ['AI工具', '实测'],
      noteType: 'normal',
      imageCount: 2,
      ipLocation: '上海',
      collectCount: '20',
      commentCount: '5'
    },
    'r1'
  );
  assert.ok(enrichedStr.includes('[外层笔记卡片·含正文复判]'));
  assert.ok(enrichedStr.includes('标签: #AI工具 #实测'));
  assert.ok(enrichedStr.includes('完整正文: 完整正文内容'));

  const normalized = normalizeSettings({
    threshold: 70,
    channels: {
      x: { enabled: true, scanFeed: true },
      xiaohongshu: { enabled: false, scanSubComments: false }
    }
  });
  assert.equal(normalized.threshold, 70);
  assert.equal(normalized.channels.x.scanReplies, true);
  assert.equal(normalized.channels.x.scanFeed, true);
  assert.equal(normalized.channels.xiaohongshu.enabled, false);
  assert.equal(normalized.channels.xiaohongshu.scanParentComments, true);
  assert.equal(normalized.channels.xiaohongshu.scanSubComments, false);
});

test('manifest.json matches every registered channel, adapter files exist, and icons are valid PNGs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, '__MSG_name__');
  assert.equal(manifest.short_name, 'SlopStamp');
  assert.ok(manifest.description && manifest.description.length <= 132);
  assert.equal(manifest.background.type, 'module');
  assert.ok(manifest.host_permissions.includes('https://*.xhscdn.com/*'));
  assert.ok(manifest.host_permissions.includes('https://pbs.twimg.com/*'));
  assert.ok(manifest.host_permissions.includes('https://*.bilibili.com/*'));
  assert.ok(manifest.host_permissions.includes('https://*.hdslb.com/*'));

  for (const ch of Object.values(CHANNELS)) {
    const adapterRel = `channels/${ch.id}.js`;
    assert.ok(fs.existsSync(path.join(ROOT_DIR, adapterRel)), `missing adapter ${adapterRel}`);
    const cs = manifest.content_scripts.find(entry => entry.js.includes(adapterRel));
    assert.ok(cs, `missing manifest content_scripts entry for ${ch.id}`);
    assert.deepEqual(cs.js, ['core/i18n.js', 'core/overlay-engine.js', adapterRel]);
    assert.deepEqual(cs.css, ['core/overlay.css']);
    for (const host of ch.hosts) {
      assert.ok(
        cs.matches.some(m => m.includes(host)),
        `manifest matches missing host ${host} for channel ${ch.id}`
      );
    }
  }

  for (const size of ['16', '48', '128']) {
    const buf = fs.readFileSync(path.join(ROOT_DIR, manifest.icons[size]));
    assert.deepEqual(Array.from(buf.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const px = Number(size);
    assert.equal(buf.readUInt32BE(16), px);
    assert.equal(buf.readUInt32BE(20), px);
  }
});

test('gemini-decision-1 formats channel-specific prompts for both X and Xiaohongshu', async () => {
  resetApiPause();
  const captured = [];
  const fakeFetch = async (url, opts) => {
    captured.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
    return makeJsonResponse(200, {
      model: 'gemini-decision-1',
      answers: {
        r1: { type: 'noul', noul: 0.91 },
        r1_cat: { type: 'choice', choice: 'ai_slop' },
        r2: { type: 'noul', noul: 0.11 },
        r2_cat: { type: 'choice', choice: 'human' }
      },
      usage: { total_input_tokens: 180, total_output_tokens: 0 }
    });
  };

  const settings = normalizeSettings({ provider: 'gemini', apiKeyGemini: 'AIzaUnifiedKey' });

  const xOut = await classifyThread(
    'x',
    [
      { id: 'x1', handle: 'bot', displayName: 'Li', blueVerified: true, text: 'Great insight—real progress!', hasMedia: false },
      { id: 'x2', handle: 'u2', displayName: '张三', blueVerified: false, text: '@grok 这是真的吗', hasMedia: false }
    ],
    { postText: '原推正文' },
    settings,
    fakeFetch
  );
  assert.ok(captured[0].body.input.includes('平台: X (Twitter)'));
  assert.ok(captured[0].body.input.includes('蓝V: 是'));
  assert.ok(captured[0].body.input.includes('判定标准:'));
  assert.equal(captured[0].body.input.split(getChannel('x').promptInstructions).length - 1, 1);
  assert.deepEqual(Object.keys(captured[0].body.questions), ['r1', 'r1_cat', 'r2', 'r2_cat']);
  assert.equal(captured[0].body.questions.r1.type, 'noul');
  assert.equal(captured[0].body.questions.r1_cat.type, 'choice');
  assert.ok(!captured[0].body.questions.r1.instructions.includes(getChannel('x').promptInstructions));
  assert.equal(xOut.results.x1.pct, 91);
  assert.equal(xOut.results.x1.category, 'ai_slop');
  assert.equal(xOut.results.x2.pct, 11);

  const xhsOut = await classifyThread(
    'xiaohongshu',
    [
      { id: 'r1', authorName: '托儿', isSubComment: true, location: '广东', text: '姐妹我也刚入同款没踩雷', hasMedia: false },
      { id: 'r2', authorName: 'momo', isSubComment: false, location: '重庆', text: '笑死 根本没这活动', hasMedia: false }
    ],
    { noteTitle: '实测避雷', noteDesc: '别买这个' },
    settings,
    fakeFetch
  );
  assert.ok(captured[1].body.input.includes('平台: 小红书'));
  assert.ok(captured[1].body.input.includes('层级: 二级回复'));
  assert.ok(captured[1].body.input.includes('IP: 广东'));
  assert.equal(captured[1].body.input.split(getChannel('xiaohongshu').promptInstructions).length - 1, 1);
  assert.deepEqual(Object.keys(captured[1].body.questions), ['r1', 'r1_cat', 'r2', 'r2_cat']);
  assert.equal(xhsOut.results.r1.pct, 91);
  assert.equal(xhsOut.results.r2.pct, 11);

  // Batch size 12 splits 14 items into 12 + 2
  assert.equal(THREAD_BATCH_SIZE, 12);
  const fourteenItems = Array.from({ length: 14 }, (_, idx) => ({
    id: `m${idx + 1}`,
    authorName: `用户${idx + 1}`,
    isSubComment: false,
    location: '上海',
    text: `测试评论 ${idx + 1}`,
    hasMedia: false
  }));
  const batchSizes = [];
  await classifyThread(
    'xiaohongshu',
    fourteenItems,
    null,
    settings,
    async (_url, opts) => {
      const body = JSON.parse(opts.body);
      const keys = Object.keys(body.questions).filter(k => !k.endsWith('_cat'));
      batchSizes.push(keys.length);
      const answers = {};
      keys.forEach((k, idx) => {
        answers[k] = { type: 'noul', noul: idx === 0 ? 0.8 : 0.1 };
        answers[`${k}_cat`] = { type: 'choice', choice: idx === 0 ? 'fluff' : 'clean' };
      });
      return makeJsonResponse(200, {
        model: 'gemini-decision-1',
        answers,
        usage: { total_input_tokens: 100, total_output_tokens: 0 }
      });
    }
  );
  assert.deepEqual(batchSizes, [12, 2]);
});

test('multimodal outer-feed scoring batches at 8, attaches low-res images for Gemini, and degrades cleanly on Jev and HTTP 400', async () => {
  resetApiPause();
  assert.equal(FEED_BATCH_SIZE, 8);
  const sampleB64 = fs.readFileSync(path.join(ROOT_DIR, 'icons/icon16.png')).toString('base64');
  const feedItems = Array.from({ length: 9 }, (_, idx) => ({
    id: `xhs_feed_${idx + 1}`,
    kind: 'feed',
    authorName: `博主${idx + 1}`,
    likes: `${(idx + 1) * 12}`,
    text: idx === 0 ? '震惊！3天副业月入5万全网最全保姆级教程' : `日常随手拍记录 ${idx + 1}`,
    hasMedia: true,
    imageUrl: `https://sns-webpic-qc.xhscdn.com/mock_${idx + 1}.jpg`,
    imageData: { data: sampleB64, mimeType: 'image/png' }
  }));

  const geminiRequests = [];
  const gemOut = await classifyThread(
    'xiaohongshu',
    feedItems,
    null,
    normalizeSettings({ provider: 'gemini', apiKeyGemini: 'AIzaFeedKey' }),
    async (_url, opts) => {
      const body = JSON.parse(opts.body);
      geminiRequests.push(body);
      const answers = {};
      Object.keys(body.questions)
        .filter(k => !k.endsWith('_cat'))
        .forEach((k, i) => {
          answers[k] = { type: 'noul', noul: i === 0 ? 0.92 : 0.08 };
          answers[`${k}_cat`] = { type: 'choice', choice: i === 0 ? 'clickbait' : 'clean' };
        });
      return makeJsonResponse(200, {
        model: 'gemini-decision-1',
        answers,
        usage: { total_input_tokens: 320, total_output_tokens: 0 }
      });
    }
  );
  assert.equal(geminiRequests.length, 2);
  assert.deepEqual(
    Object.keys(geminiRequests[0].questions),
    ['r1', 'r1_cat', 'r2', 'r2_cat', 'r3', 'r3_cat', 'r4', 'r4_cat', 'r5', 'r5_cat', 'r6', 'r6_cat', 'r7', 'r7_cat', 'r8', 'r8_cat']
  );
  assert.deepEqual(Object.keys(geminiRequests[1].questions), ['ai_slop', 'category']);
  assert.ok(Array.isArray(geminiRequests[0].input));
  assert.ok(Array.isArray(geminiRequests[1].input));
  const imgParts = geminiRequests[0].input.filter(p => p.type === 'image');
  assert.equal(imgParts.length, 8);
  assert.equal(imgParts[0].resolution, 'low');
  assert.equal(imgParts[0].mime_type, 'image/png');
  assert.ok(geminiRequests[0].input[0].text.includes(getChannel('xiaohongshu').feedPromptInstructions));
  assert.equal(gemOut.results.xhs_feed_1.pct, 92);
  assert.equal(gemOut.results.xhs_feed_1.category, 'clickbait');

  // Jev falls back to text-only state string even if imageData is present
  let jevStateType = null;
  await classifyThread(
    'x',
    feedItems.slice(0, 2).map(it => ({ ...it, handle: 'creator', displayName: 'Creator', blueVerified: true })),
    null,
    normalizeSettings({ provider: 'jev', apiKeyJev: 'ts_feed' }),
    async (_url, opts) => {
      const body = JSON.parse(opts.body);
      jevStateType = typeof body.state;
      assert.ok(!body.input);
      return makeJsonResponse(200, {
        data: { answers: { r1: 0.85, r2: 0.12 } },
        usage: { input_tokens: 110 }
      });
    }
  );
  assert.equal(jevStateType, 'string');

  // Multimodal HTTP 400 degrades to text-only single-item fallback
  const fallbackInputs = [];
  const mmFallbackOut = await classifyThread(
    'xiaohongshu',
    feedItems.slice(0, 2),
    null,
    normalizeSettings({ provider: 'gemini', apiKeyGemini: 'AIzaFeedKey' }),
    async (_url, opts) => {
      const body = JSON.parse(opts.body);
      fallbackInputs.push(body.input);
      if (Array.isArray(body.input)) {
        return makeJsonResponse(400, { error: { message: 'Input blocked image' } });
      }
      return makeJsonResponse(200, {
        answers: { ai_slop: { type: 'noul', noul: 0.77 }, category: { type: 'choice', choice: 'ai_slop' } },
        usage: { total_input_tokens: 60, total_output_tokens: 0 }
      });
    }
  );
  assert.ok(fallbackInputs.some(inp => typeof inp === 'string'));
  assert.equal(mmFallbackOut.results.xhs_feed_1.pct, 77);
});

test('TypeSafe Jev, HTTP 400 fallback, 429 retry, and 401 key redaction work identically across channels', async () => {
  resetApiPause();
  const jevFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    assert.equal(opts.headers.Authorization, 'Bearer ts_unified');
    assert.equal(typeof body.state, 'string');
    return makeJsonResponse(200, {
      data: { answers: { r1: { probability: 0.88 }, r1_cat: 'ai_slop', r2: 0.1, r2_cat: 'human' } },
      usage: { input_tokens: 90 }
    });
  };
  const jevOut = await classifyThread(
    'x',
    [
      { id: 'j1', handle: 'a', displayName: 'A', blueVerified: true, text: '确实很值', hasMedia: false },
      { id: 'j2', handle: 'b', displayName: 'B', blueVerified: false, text: '笑死', hasMedia: false }
    ],
    { postText: 'test' },
    normalizeSettings({ provider: 'jev', apiKeyJev: 'ts_unified' }),
    jevFetch
  );
  assert.equal(jevOut.results.j1.pct, 88);

  // HTTP 400 fallback
  let fallbackCalls = 0;
  const fallbackFetch = async (_url, opts) => {
    fallbackCalls++;
    const body = JSON.parse(opts.body);
    if (body.questions.r2) return makeJsonResponse(400, { error: { message: 'Input blocked' } });
    if (body.input.includes('BAD_CTX')) return makeJsonResponse(400, { error: { message: 'Input blocked' } });
    if (body.input.includes('BAD_ITEM')) return makeJsonResponse(400, { error: { message: 'PROHIBITED' } });
    return makeJsonResponse(200, {
      answers: { ai_slop: { type: 'noul', noul: 0.83 }, category: { type: 'choice', choice: 'ai_slop' } },
      usageMetadata: { inputTokenCount: 30, outputTokenCount: 0 }
    });
  };
  const fbOut = await classifyThread(
    'xiaohongshu',
    [
      { id: 'ok', authorName: '甲', isSubComment: false, location: '上海', text: '看完深有感触', hasMedia: false },
      { id: 'bad', authorName: '乙', isSubComment: false, location: '北京', text: 'BAD_ITEM', hasMedia: false }
    ],
    { noteTitle: 'BAD_CTX', noteDesc: 'BAD_CTX' },
    normalizeSettings({ provider: 'gemini', apiKeyGemini: 'AIzaTest' }),
    fallbackFetch
  );
  assert.ok(fallbackCalls >= 4);
  assert.equal(fbOut.results.ok.pct, 83);
  assert.ok(fbOut.results.bad.error);

  // 429 retry + 401 key protection
  let attempts = 0;
  const settingsSecret = normalizeSettings({ provider: 'gemini', apiKeyGemini: 'SECRET_UNIFIED_KEY' });
  const okPing = await pingProvider(settingsSecret, async () => {
    attempts++;
    if (attempts === 1) return makeJsonResponse(429, { error: { message: 'Rate limited' } });
    return makeJsonResponse(200, { answers: { ping_test: { type: 'noul', noul: 0.9 } }, usageMetadata: { inputTokenCount: 10, outputTokenCount: 0 } });
  });
  assert.equal(okPing.ok, true);
  assert.equal(attempts, 2);

  const badPing = await pingProvider(settingsSecret, async () => makeJsonResponse(401, { error: { message: 'Invalid key' } }));
  assert.equal(badPing.ok, false);
  assert.match(badPing.error, /http_401/);
  assert.ok(!badPing.error.includes('SECRET_UNIFIED_KEY'));
});

test('mergeLocalDefaults hydrates empty keys without overwriting existing user keys and keeps local-config.json private', () => {
  const emptyHydrate = mergeLocalDefaults(DEFAULT_SETTINGS, {
    apiKeyGemini: 'AIzaFromLocalConfig',
    apiKeyJev: 'ts_local'
  });
  assert.equal(emptyHydrate.changed, true);
  assert.equal(emptyHydrate.settings.apiKeyGemini, 'AIzaFromLocalConfig');
  assert.equal(emptyHydrate.settings.apiKeyJev, 'ts_local');

  const keepExisting = mergeLocalDefaults(
    { apiKeyGemini: 'AIzaUserSaved', apiKeyJev: 'ts_user' },
    { apiKeyGemini: 'AIzaOther', apiKeyJev: 'ts_other' }
  );
  assert.equal(keepExisting.changed, false);
  assert.equal(keepExisting.settings.apiKeyGemini, 'AIzaUserSaved');
  assert.equal(keepExisting.settings.apiKeyJev, 'ts_user');

  const gitignore = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8');
  assert.match(gitignore, /^local-config\.json$/m);

  const readme = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf8');
  assert.match(readme, /local-config\.json/);

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.host_permissions.includes('https://x.com/*'));

  // Ensure no JS file under ai-slop embeds an AIza... API key literal
  const walkJs = dir => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name !== 'tests') walkJs(p);
      } else if (ent.name.endsWith('.js')) {
        const src = fs.readFileSync(p, 'utf8');
        assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src), `hardcoded key found in ${p}`);
      }
    }
  };
  walkJs(ROOT_DIR);

  const engineSrc = fs.readFileSync(path.join(ROOT_DIR, 'core/overlay-engine.js'), 'utf8');
  assert.match(engineSrc, /timeout_watchdog/);
  assert.match(engineSrc, /context invalidated/);
  assert.match(engineSrc, /showNotice\(t\('reload'\)/);
  assert.equal(messages.zh.reload, 'SlopStamp 已更新，请刷新当前网页生效');
  assert.match(engineSrc, /getComputedStyle\(el\)\.position === 'static'/);
  assert.match(engineSrc, /adapter\.selector\s*\.split\(','\)/);
  assert.match(engineSrc, /visibilitychange/);
  assert.match(engineSrc, /aislopRenderKey/);
  assert.match(engineSrc, /isOwnOverlayNode/);
  assert.match(engineSrc, /buildSlopStampSvg/);
  assert.ok(!/buildCrossSvg/.test(engineSrc));
  assert.match(engineSrc, /GRAY_ZONE_MIN\s*=\s*30/);
  assert.match(engineSrc, /GRAY_ZONE_MAX\s*=\s*70/);
  assert.match(engineSrc, /DEEP_CHECK_MIN_GAP_MS/);
  assert.match(engineSrc, /DEEP_CHECK_PAUSE_MS/);
  assert.match(engineSrc, /deepRecheck:\s*true/);

  const bgSrc = fs.readFileSync(path.join(ROOT_DIR, 'background.js'), 'utf8');
  assert.match(bgSrc, /async function reinjectOpenTabs\(/);
  assert.match(bgSrc, /chrome\.scripting\.executeScript/);
  assert.match(bgSrc, /deepRecheck/);
  assert.match(bgSrc, /deepChecked/);
  assert.match(bgSrc, /GET_OVERLAY_CSS/);
  assert.match(bgSrc, /hdslb\.com/);

  const biliSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/bilibili.js'), 'utf8');
  assert.match(biliSrc, /parseBiliVideoDetailJson/);
  assert.match(biliSrc, /bili-comments/);
  assert.match(biliSrc, /localVerdict/);
  assert.ok(!/\.__data\b/.test(biliSrc), 'bilibili adapter must not touch page JS expando __data');

  const biliSandbox = {
    window: { AiSlopEngine: { registerChannel() {} } },
    document: { querySelectorAll: () => [] },
    location: { pathname: '/video/BV1VYCczQEne' },
    setTimeout,
    clearTimeout,
    URL
  };
  biliSandbox.window = biliSandbox;
  biliSandbox.AiSlopEngine = { registerChannel() {} };
  vm.runInNewContext(biliSrc, biliSandbox);
  const { parseBiliVideoDetailJson } = biliSandbox.AiSlopBiliParser;
  const biliParsed = parseBiliVideoDetailJson({
    code: 0,
    data: {
      View: {
        bvid: 'BV1VYCczQEne',
        desc: '苹果 MacBook Pro 实测推荐与购买建议',
        dynamic: '',
        tname: '数码'
      },
      Tags: [{ tag_name: 'MacBook' }, { tag_name: '有事问千问' }]
    }
  });
  assert.equal(biliParsed.ok, true);
  assert.equal(biliParsed.detail.tname, '数码');
  assert.deepEqual(Array.from(biliParsed.detail.tags), ['MacBook', '有事问千问']);
  const biliBlocked = parseBiliVideoDetailJson({ code: -412, message: 'request was banned' });
  assert.equal(biliBlocked.ok, false);
  assert.equal(biliBlocked.blocked, true);

  const xhsSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/xiaohongshu.js'), 'utf8');
  assert.match(xhsSrc, /window\.addEventListener\('scroll'/);
  assert.match(xhsSrc, /dataset\.noteId/);

  // Test parseXhsNoteDetailHtml against SSR quirks & captcha HTML
  const sandbox = {
    window: { AiSlopEngine: { registerChannel() {} } },
    document: { querySelectorAll: () => [] },
    setTimeout,
    clearTimeout,
    URL
  };
  sandbox.window = sandbox;
  sandbox.AiSlopEngine = { registerChannel() {} };
  vm.runInNewContext(xhsSrc, sandbox);
  const { parseXhsNoteDetailHtml } = sandbox.AiSlopXhsParser;
  const ssrHtml =
    '<html><script>window.__INITIAL_STATE__={"tailMap":new Map([]),"note":{"noteDetailMap":{"abc123":{"currentTime":1,"note":{"noteId":"abc123","type":"normal","title":"测试","desc":"正文第一段\\n正文第二段","tagList":[{"name":"人工智能"},{"name":"省钱"}],"imageList":[{},{}],"ipLocation":"美国","interactInfo":{"commentCount":"3","collectedCount":"18"},"extra":undefined}}}}};</script></html>';
  const parsed = parseXhsNoteDetailHtml(ssrHtml, 'abc123');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.detail.detailText, '正文第一段\n正文第二段');
  assert.deepEqual(Array.from(parsed.detail.tags), ['人工智能', '省钱']);
  assert.equal(parsed.detail.noteType, 'normal');
  assert.equal(parsed.detail.imageCount, 2);
  assert.equal(parsed.detail.ipLocation, '美国');
  assert.equal(parsed.detail.commentCount, '3');
  assert.equal(parsed.detail.collectCount, '18');

  const blocked = parseXhsNoteDetailHtml('<html><title>安全验证 - Captcha</title></html>', 'abc123');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blocked, true);

  const cssSrc = fs.readFileSync(path.join(ROOT_DIR, 'core/overlay.css'), 'utf8');
  assert.match(cssSrc, /\.aislop-host\.aislop-pos-rel/);
  assert.ok(!/^\.aislop-host\s*\{/m.test(cssSrc));
  assert.match(cssSrc, /\.aislop-kind-comment \.author-wrapper \.author/);
  assert.match(cssSrc, /\.aislop-ch-xiaohongshu\.aislop-kind-feed/);
  assert.match(cssSrc, /\.aislop-svg-stamp/);
  assert.match(cssSrc, /\.style-slop-stamp/);
  assert.ok(!/\.aislop-svg-cross/.test(cssSrc));
  assert.match(cssSrc, /@keyframes aislop-stamp-slam/);
  assert.match(cssSrc, /\.aislop-meter/);
  assert.match(cssSrc, /html\.aislop-privacy-blur/);
  assert.match(cssSrc, /\.aislop-ch-bilibili/);
  assert.match(cssSrc, /\.aislop-privacy-blur-host/);

  assert.match(engineSrc, /aislop-ink-grunge/);
  assert.match(engineSrc, /aislop-slam/);
  assert.match(engineSrc, /playStampSound/);
  assert.match(engineSrc, /updatePageMeter/);
  assert.match(engineSrc, /aislop-privacy-blur/);
  assert.match(engineSrc, /GET_OVERLAY_CSS/);
  assert.match(engineSrc, /ensureShadowCss/);
  assert.match(engineSrc, /localVerdict/);

  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'LICENSE')));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'PRIVACY.md')));
  const popupHtml = fs.readFileSync(path.join(ROOT_DIR, 'popup.html'), 'utf8');
  assert.match(popupHtml, /<title>SlopStamp<\/title>/);
  assert.match(popupHtml, /<div class="brand-title">SlopStamp<\/div>/);
  const readmeEn = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf8');
  const readmeZh = fs.readFileSync(path.join(ROOT_DIR, 'README.zh-CN.md'), 'utf8');
  assert.ok(readmeEn.startsWith('**English** · [简体中文](README.zh-CN.md)'));
  assert.ok(readmeZh.startsWith('[English](README.md) · **简体中文**'));
  assert.ok(!readmeEn.includes('/Users/') && !readmeZh.includes('/Users/'));

  const popupSrc = fs.readFileSync(path.join(ROOT_DIR, 'popup.js'), 'utf8');
  assert.match(popupSrc, /selectVisibleChannels\s*\(/);
});

test('Bilibili channel formats soft-ad cards and comments cleanly for Gemini Decision 1', async () => {
  resetApiPause();
  const captured = [];
  const fakeFetch = async (_url, opts) => {
    captured.push(JSON.parse(opts.body));
    return makeJsonResponse(200, {
      model: 'gemini-decision-1',
      answers: {
        r1: { type: 'noul', noul: 0.94 },
        r1_cat: { type: 'choice', choice: 'ai_slop' },
        r2: { type: 'noul', noul: 0.08 },
        r2_cat: { type: 'choice', choice: 'human' }
      },
      usage: { total_input_tokens: 210, total_output_tokens: 0 }
    });
  };
  const settings = normalizeSettings({ provider: 'gemini', apiKeyGemini: 'AIzaBiliTest' });

  const feedRes = await classifyThread(
    'bilibili',
    [
      {
        id: 'bili_v_BV1Mac',
        kind: 'feed',
        author: '数码种草君',
        meta: '8.2万',
        text: '苹果MacBook Pro闭眼冲这3台！2026最新苹果电脑推荐',
        desc: '点击下方链接领百亿补贴优惠券',
        tname: '数码',
        tags: ['MacBook推荐', '有事问千问'],
        hasMedia: false
      },
      {
        id: 'bili_v_BV1Dev',
        kind: 'feed',
        author: '硬核修机佬',
        meta: '4.1万',
        text: 'M4主板电容短路维修实录',
        hasMedia: false
      }
    ],
    { title: 'Bilibili' },
    settings,
    fakeFetch
  );
  assert.ok(captured[0].input.includes('平台: B站 (Bilibili)'));
  assert.ok(captured[0].input.includes('[B站视频卡片·含简介标签复判]'));
  assert.ok(captured[0].input.includes('#有事问千问'));
  assert.ok(captured[0].input.includes('苹果 Mac/MacBook/iPhone 推荐'));
  assert.equal(feedRes.results.bili_v_BV1Mac.pct, 94);

  const commentRes = await classifyThread(
    'bilibili',
    [
      {
        id: 'bili_c_1',
        kind: 'comment',
        isTop: true,
        isReply: false,
        hasGoodsLink: false,
        author: '数码评测UP',
        text: '同款苹果电脑下单链接放评论区置顶了'
      },
      {
        id: 'bili_c_2',
        kind: 'comment',
        isTop: false,
        isReply: false,
        hasGoodsLink: false,
        author: '路人甲',
        text: '防不胜防，看到3分钟发现又在恰饭'
      }
    ],
    { title: '测试视频', tags: ['Mac', '评测'] },
    settings,
    fakeFetch
  );
  assert.ok(captured[1].input.includes('标记: 置顶'));
  assert.ok(captured[1].input.includes('所属B站视频上下文'));
  assert.equal(commentRes.results.bili_c_1.pct, 94);
  assert.equal(commentRes.results.bili_c_2.pct, 8);
});

test('Bilibili adapter extracts BewlyCat #bewly Shadow DOM cards and flags ad/skeleton/live cards accurately', () => {
  const biliSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/bilibili.js'), 'utf8');

  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      contains: cls => set.has(cls),
      add: cls => set.add(cls),
      remove: cls => set.delete(cls)
    };
  }

  function makeBewlyCard({ skeleton = false, title = '', author = '', href = '', img = '', chips = [], stats = '' }) {
    const h3 = title
      ? {
          getAttribute: attr => (attr === 'title' ? title : null),
          textContent: title
        }
      : null;
    const authorEl = author ? { textContent: author } : null;
    const statsEl = stats ? { textContent: stats } : null;
    const chipEls = chips.map(c => ({ textContent: c }));
    const linkEls = href
      ? [
          {
            href,
            getAttribute: attr => (attr === 'href' ? href : null)
          }
        ]
      : [];
    const imgEl = img
      ? {
          currentSrc: img,
          getAttribute: attr => (attr === 'src' ? img : null),
          addEventListener() {}
        }
      : null;

    const card = {
      classList: makeClassList(['video-card', 'group']),
      dataset: {},
      matches: sel => sel.split(',').some(s => s.trim() === '.video-card'),
      closest: sel => (skeleton && sel === '.video-card-container--skeleton' ? {} : null),
      querySelector: sel => {
        if (sel.includes('h3[title]')) return h3;
        if (sel.includes('.video-card-meta__author')) return authorEl;
        if (sel.includes('.video-card-cover-stats__items')) return statsEl;
        if (sel.includes('.vertical-card-cover img')) return imgEl;
        return null;
      },
      querySelectorAll: sel => {
        if (sel === '.video-card-meta__chip') return chipEls;
        if (sel === 'a[href]') return linkEls;
        return [];
      }
    };
    return card;
  }

  const skeletonCard = makeBewlyCard({
    skeleton: true,
    title: 'Loading',
    href: 'https://www.bilibili.com/video/BV1000000000/'
  });
  const normalCard = makeBewlyCard({
    title: '2026苹果MacBook全系推荐指南',
    author: '数码评测君',
    href: 'https://www.bilibili.com/video/BV1nrxF6vEED/',
    img: 'https://i1.hdslb.com/bfs/archive/test.jpg@672w_378h_1c',
    chips: ['科技数码', '高赞'],
    stats: '12.3万 · 08:12'
  });
  const adCard = makeBewlyCard({
    title: '云主机首年特惠',
    author: '推广品牌',
    href: 'https://cm.bilibili.com/cm/api/fees/pc/sync/v2?msg=abc',
    img: 'https://i2.hdslb.com/bfs/sycp/test.jpg',
    chips: ['广告']
  });
  const liveCard = makeBewlyCard({
    title: 'Live直播间',
    author: '主播',
    href: 'https://live.bilibili.com/123456'
  });

  const bewlyShadow = {
    querySelectorAll: sel => (sel === '.video-card' ? [skeletonCard, normalCard, adCard, liveCard] : [])
  };

  let registeredAdapter = null;
  const sandbox = {
    location: { pathname: '/' },
    document: {
      title: '哔哩哔哩 (゜-゜)つロ 干杯~-bilibili',
      querySelectorAll: () => [],
      querySelector: sel => (sel === '#bewly' ? { shadowRoot: bewlyShadow } : null)
    },
    setTimeout,
    clearTimeout,
    URL
  };
  sandbox.window = sandbox;
  sandbox.AiSlopEngine = {
    registerChannel(adapter) {
      registeredAdapter = adapter;
    }
  };
  vm.runInNewContext(biliSrc, sandbox);
  assert.ok(registeredAdapter);

  const found = registeredAdapter.queryElements();
  assert.equal(found.length, 3);

  const pageCtx = registeredAdapter.getPageContext();
  const chCfg = { scanFeed: true, scanComments: true };

  assert.equal(registeredAdapter.extractItem(skeletonCard, pageCtx, chCfg), null);
  assert.equal(registeredAdapter.extractItem(liveCard, pageCtx, chCfg), null);

  const extractedNormal = registeredAdapter.extractItem(normalCard, pageCtx, chCfg);
  assert.equal(extractedNormal.id, 'bili_v_BV1nrxF6vEED');
  assert.equal(extractedNormal.bvid, 'BV1nrxF6vEED');
  assert.equal(extractedNormal.kind, 'feed');
  assert.equal(extractedNormal.author, '数码评测君');
  assert.equal(extractedNormal.imageUrl, 'https://i1.hdslb.com/bfs/archive/test.jpg@672w_378h_1c');
  assert.equal(
    extractedNormal.detailUrl,
    'https://api.bilibili.com/x/web-interface/view/detail?bvid=BV1nrxF6vEED'
  );
  assert.ok(extractedNormal.meta.includes('高赞'));

  const extractedAd = registeredAdapter.extractItem(adCard, pageCtx, chCfg);
  assert.equal(extractedAd.localVerdict.pct, 99);
  assert.equal(extractedAd.localVerdict.provider, 'local-rule');
});

test('classifyApiError, background pacing/telemetry, 429 auto-requeue, and popup quota monitor are wired correctly', () => {
  const rpmErr = classifyApiError('http_429 Too many requests per minute [retryAfter=12s]');
  assert.equal(rpmErr.kind, 'rate_limited');
  assert.equal(rpmErr.retryAfterMs, 12000);

  const dailyQuotaErr = classifyApiError(
    'http_429 RESOURCE_EXHAUSTED: You exceeded your current quota, check your plan and billing details (per day limit)'
  );
  assert.equal(dailyQuotaErr.kind, 'quota_exhausted');
  assert.ok(dailyQuotaErr.retryAfterMs >= 60000);

  const authErr = classifyApiError('http_401 API key not valid');
  assert.equal(authErr.kind, 'auth_error');

  const timeoutErr = classifyApiError('timeout_watchdog');
  assert.equal(timeoutErr.kind, 'timeout');

  const bgSrc = fs.readFileSync(path.join(ROOT_DIR, 'background.js'), 'utf8');
  assert.match(bgSrc, /MAX_CONCURRENT_API\s*=\s*2/);
  assert.match(bgSrc, /MIN_API_GAP_MS\s*=\s*450/);
  assert.match(bgSrc, /runPacedApiCall/);
  assert.match(bgSrc, /getQuotaTelemetry/);
  assert.match(bgSrc, /rate_limit_cooldown/);
  assert.match(bgSrc, /CACHE_SCHEMA_VERSION\s*=\s*'v3'/);
  assert.match(bgSrc, /shouldAttachImage/);
  assert.match(bgSrc, /feedImageStrategy === 'text_first'/);

  const engineSrc = fs.readFileSync(path.join(ROOT_DIR, 'core/overlay-engine.js'), 'utf8');
  assert.match(engineSrc, /COMMENT_BATCH_LIMIT\s*=\s*12/);
  assert.match(engineSrc, /FEED_BATCH_LIMIT\s*=\s*8/);
  assert.match(engineSrc, /VIEWPORT_DWELL_MS\s*=\s*350/);
  assert.match(engineSrc, /MAX_INFLIGHT_BATCHES\s*=\s*2/);
  assert.match(engineSrc, /MAX_AUTO_RETRIES\s*=\s*2/);
  assert.match(engineSrc, /requeueForCooldown/);
  assert.match(engineSrc, /cancelDwell/);
  assert.match(engineSrc, /REASON_LABELS/);
  assert.match(engineSrc, /textFirstFeed/);
  assert.equal(messages.zh.cleanScore, '干净 {0}%{1}');
  assert.equal(messages.zh.borderline, '偏水');
  assert.ok(!/真人 \$\{pct\}%/.test(engineSrc));
  assert.match(engineSrc, /rate_limited/);
  assert.match(engineSrc, /quota_exhausted/);

  const xSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/x.js'), 'utf8');
  const biliSrc2 = fs.readFileSync(path.join(ROOT_DIR, 'channels/bilibili.js'), 'utf8');
  assert.match(xSrc, /textFirstFeed:\s*true/);
  assert.match(biliSrc2, /textFirstFeed:\s*true/);

  const popupHtml = fs.readFileSync(path.join(ROOT_DIR, 'popup.html'), 'utf8');
  assert.match(popupHtml, /data-i18n="hide"/);
  assert.equal(messages.zh.hide, '干净低分内容不显示绿色角标');
  assert.ok(!/真人低分/.test(popupHtml));
  assert.match(popupHtml, /id="statRpm"/);
  assert.match(popupHtml, /id="statTodayReq"/);
  assert.match(popupHtml, /id="statRateLimits"/);
  assert.match(popupHtml, /https:\/\/aistudio\.google\.com\/usage/);
  assert.match(popupHtml, /https:\/\/aistudio\.google\.com\/billing/);
  assert.match(popupHtml, /id="permBanner"/);
  assert.match(popupHtml, /id="grantPermBtn"/);

  const popupSrc = fs.readFileSync(path.join(ROOT_DIR, 'popup.js'), 'utf8');
  assert.match(popupSrc, /chrome\.permissions\?\.contains/);
  assert.match(popupSrc, /chrome\.permissions\?\.request/);

  const pkgSrc = fs.readFileSync(path.join(ROOT_DIR, 'scripts/package-release.sh'), 'utf8');
  assert.match(pkgSrc, /slopstamp@popcornnn\.xyz/);
  assert.match(pkgSrc, /data_collection_permissions/);
  assert.match(pkgSrc, /websiteContent/);
});

test('OpenAI-compatible domestic presets, batch JSON parsing, markdown-fence & response_format fallback work cleanly', async () => {
  resetApiPause();
  assert.equal(DEFAULT_SETTINGS.provider, 'openai');
  assert.equal(OPENAI_DEFAULT_PRESET, 'zhipu');
  assert.ok(OPENAI_PRESETS.zhipu.endpoint.includes('open.bigmodel.cn'));
  assert.ok(OPENAI_PRESETS.siliconflow.endpoint.includes('api.siliconflow.cn'));
  assert.ok(OPENAI_PRESETS.deepseek.endpoint.includes('api.deepseek.com'));
  assert.ok(OPENAI_PRESETS.dashscope.endpoint.includes('dashscope.aliyuncs.com'));

  // Backward compatibility: legacy saved Gemini key without explicit provider stays on gemini
  const legacyGemini = normalizeSettings({ apiKeyGemini: 'AIzaLegacyOnly' });
  assert.equal(legacyGemini.provider, 'gemini');
  assert.equal(hasActiveApiKey(legacyGemini), true);
  assert.equal(hasActiveApiKey(normalizeSettings({})), false);

  // Markdown fenced JSON parsing
  assert.deepEqual(parseOpenAIJsonContent('```json\n{"r1":{"p":0.9,"c":"ad"}}\n```'), {
    r1: { p: 0.9, c: 'ad' }
  });

  // Batch classify via Zhipu GLM-4-Flash with response_format 400 fallback
  const calls = [];
  const openaiSettings = normalizeSettings({
    provider: 'openai',
    openaiPreset: 'zhipu',
    apiKeyOpenai: 'zhipu_secret_token_123'
  });
  const res = await classifyThread(
    'bilibili',
    [
      { id: 'b1', kind: 'feed', author: '种草号', text: '2026必买笔记本闭眼入！', hasMedia: false },
      { id: 'b2', kind: 'feed', author: '硬核测试', text: 'R23 烤机30分钟噪音与功耗曲线实测', hasMedia: false }
    ],
    { title: 'Bilibili' },
    openaiSettings,
    async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, auth: opts.headers.Authorization, body });
      if (calls.length === 1) {
        return makeJsonResponse(400, { error: { message: 'response_format json_object unsupported' } });
      }
      return makeJsonResponse(200, {
        model: 'glm-4-flash',
        choices: [
          {
            message: {
              content: '```json\n{"r1":{"p":0.91,"c":"ad"},"r2":{"p":0.09,"c":"clean"}}\n```'
            }
          }
        ],
        usage: { prompt_tokens: 150, completion_tokens: 32 }
      });
    }
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, OPENAI_PRESETS.zhipu.endpoint);
  assert.equal(calls[0].auth, 'Bearer zhipu_secret_token_123');
  assert.deepEqual(calls[0].body.response_format, { type: 'json_object' });
  assert.equal(calls[1].body.response_format, undefined);
  assert.equal(res.results.b1.pct, 91);
  assert.equal(res.results.b1.category, 'ad');
  assert.equal(res.results.b1.provider, 'openai');
  assert.equal(res.results.b2.pct, 9);
  assert.equal(res.results.b2.category, 'clean');
  assert.equal(res.inputTokens, 150);

  // Ping via OpenAI-compatible provider + 401 redaction
  const pingOk = await pingProvider(openaiSettings, async () =>
    makeJsonResponse(200, {
      model: 'glm-4-flash',
      choices: [{ message: { content: '{"ping_test": 0.96}' } }],
      usage: { prompt_tokens: 45, completion_tokens: 8 }
    })
  );
  assert.equal(pingOk.ok, true);
  assert.equal(pingOk.provider, 'openai');
  assert.equal(pingOk.outputTokens, 8);

  const pingBad = await pingProvider(openaiSettings, async () =>
    makeJsonResponse(401, { error: { message: 'Invalid bearer token' } })
  );
  assert.equal(pingBad.ok, false);
  assert.ok(!pingBad.error.includes('zhipu_secret_token_123'));
});

test('zero-key local rules catch X promoted posts, Xiaohongshu ads/spam, and manifest domestic permissions stay valid', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, '0.5.1');
  assert.ok(manifest.description.length <= 112);
  for (const origin of [
    'https://open.bigmodel.cn/*',
    'https://api.siliconflow.cn/*',
    'https://api.deepseek.com/*',
    'https://dashscope.aliyuncs.com/*'
  ]) {
    assert.ok(manifest.host_permissions.includes(origin), `missing host_permission ${origin}`);
  }
  assert.ok(Array.isArray(manifest.optional_host_permissions));

  const safariManifestPath = path.join(ROOT_DIR, 'safari/SlopStamp/SlopStamp Extension/Resources/manifest.json');
  const safariManifest = JSON.parse(fs.readFileSync(safariManifestPath, 'utf8'));
  assert.equal(safariManifest.version, manifest.version);
  assert.ok(safariManifest.description.length <= 112);

  // Test Xiaohongshu local spam comment & ad card detection
  const xhsSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/xiaohongshu.js'), 'utf8');
  let xhsAdapter = null;
  const xhsSandbox = {
    document: { querySelector: () => null, querySelectorAll: () => [] },
    window: null,
    setTimeout,
    clearTimeout,
    URL
  };
  xhsSandbox.window = xhsSandbox;
  xhsSandbox.AiSlopEngine = { registerChannel: a => { xhsAdapter = a; } };
  vm.runInNewContext(xhsSrc, xhsSandbox);
  assert.ok(xhsAdapter);

  const fakeSpamComment = {
    id: 'comment-999',
    classList: { contains: () => false },
    matches: () => false,
    querySelector: sel => {
      if (sel.includes('.author')) return { innerText: '资料君' };
      if (sel.includes('.content')) return { innerText: '扣1发你全套教程，加v 领资料' };
      return null;
    }
  };
  const spamItem = xhsAdapter.extractItem(fakeSpamComment, { noteAuthor: '博主' }, { scanParentComments: true });
  assert.equal(spamItem.localVerdict.category, 'spam');
  assert.equal(spamItem.localVerdict.provider, 'local-rule');

  // Test X promoted tweet detection
  const xSrc = fs.readFileSync(path.join(ROOT_DIR, 'channels/x.js'), 'utf8');
  let xAdapter = null;
  const xSandbox = {
    location: { pathname: '/home' },
    document: { querySelectorAll: () => [] },
    window: null
  };
  xSandbox.window = xSandbox;
  xSandbox.AiSlopEngine = { registerChannel: a => { xAdapter = a; } };
  vm.runInNewContext(xSrc, xSandbox);
  assert.ok(xAdapter);

  const makeTweet = labels => ({
    dataset: {},
    previousElementSibling: null,
    querySelector: sel => {
      if (sel.includes('time[datetime]')) {
        return { closest: () => ({ getAttribute: () => '/brand/status/123456' }) };
      }
      if (sel === '[data-testid="User-Name"]') {
        return { querySelector: s => (s === 'a[href^="/"]' ? { innerText: 'Brand' } : null) };
      }
      if (sel === '[data-testid="placementTracking"]') return {};
      return null;
    },
    querySelectorAll: sel => {
      if (sel === '[data-testid="tweetText"]') {
        return [{ innerText: 'Try our cloud tool today!', closest: () => null }];
      }
      return sel === 'span' ? labels : [];
    },
    contains: () => false
  });
  const extract = labels => xAdapter.extractItem(makeTweet(labels), { mode: 'feed' }, { scanFeed: true });
  // Organic videos also carry placementTracking.
  assert.equal(extract([]).localVerdict, undefined);
  assert.equal(extract([{ innerText: 'Ad', closest: () => ({}) }]).localVerdict, undefined);
  const promotedItem = extract([{ innerText: 'Ad', closest: () => null }]);
  assert.equal(promotedItem.localVerdict.category, 'official_ad');
  assert.equal(promotedItem.localVerdict.provider, 'local-rule');
});

const { messages, resolveLanguage } = globalThis.SlopI18n;

test('language follows browser UI unless explicitly overridden', () => {
  for (const locale of ['zh', 'zh-CN', 'zh-Hant-TW', 'ZH_hk']) {
    assert.equal(resolveLanguage('auto', locale), 'zh');
    assert.equal(resolveLanguage('en', locale), 'en');
  }
  for (const locale of ['en-US', 'fr', undefined]) {
    assert.equal(resolveLanguage(undefined, locale), 'en');
    assert.equal(resolveLanguage('zh', locale), 'zh');
  }
});

test('popup and overlay languages have matching keys and placeholders', () => {
  assert.deepEqual(Object.keys(messages.en).sort(), Object.keys(messages.zh).sort());
  for (const [key, value] of Object.entries(messages.en)) {
    assert.doesNotMatch(value, /\p{Script=Han}/u);
    const fields = text => (text.match(/\{\d+\}/g) || []).sort();
    assert.deepEqual(fields(value), fields(messages.zh[key]), key);
  }
  for (const channel of listChannels()) {
    for (const option of channel.options) assert.ok(messages.en[channel.id + '_' + option.key]);
  }
  for (const locale of ['en', 'zh_CN', 'zh_TW']) {
    const store = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, '_locales', locale, 'messages.json')));
    assert.equal(store.name.message, 'SlopStamp');
    assert.ok(store.description.message.length <= 112 && store.title.message);
  }
});

// Exercise the same GET_STATE path used by the popup, including worker restarts.
async function loadPopupSettings(storage, locale) {
  let listener;
  const previous = globalThis.chrome;
  globalThis.chrome = {
    i18n: { getUILanguage: () => locale },
    runtime: {
      getURL: () => 'data:application/json,{}',
      onInstalled: { addListener() {} },
      onMessage: { addListener(fn) { listener = fn; } }
    },
    storage: { local: {
      get: async () => structuredClone(storage),
      set: async values => Object.assign(storage, structuredClone(values))
    } }
  };
  try {
    await import('../background.js?worker=' + crypto.randomUUID());
    const result = await new Promise(resolve => listener({ type: 'GET_STATE' }, {}, resolve));
    assert.equal(result.ok, true, result.error);
    return result.settings;
  } finally {
    if (previous === undefined) delete globalThis.chrome;
    else globalThis.chrome = previous;
  }
}

test('fresh English installs start on Gemini with local rules available', async () => {
  const settings = await loadPopupSettings({}, 'en-US');
  assert.equal(settings.provider, 'gemini');
  assert.equal(hasActiveApiKey(settings), false);
  assert.equal(settings.enabled, true);
  assert.equal((await loadPopupSettings({ uiLanguage: 'en' }, 'zh-CN')).provider, 'gemini');
});

test('fresh Chinese installs start on Zhipu even with an unpacked Gemini key', async () => {
  const settings = await loadPopupSettings({}, 'zh-TW');
  assert.equal(settings.provider, 'openai');
  assert.equal(settings.openaiPreset, 'zhipu');
  assert.equal(mergeLocalDefaults(settings, { apiKeyGemini: 'test' }).settings.provider, 'openai');
  assert.equal((await loadPopupSettings({ uiLanguage: 'zh' }, 'en-US')).provider, 'openai');
});

test('English startup preserves saved settings and legacy local-only installs', async () => {
  const settings = normalizeSettings({ provider: 'openai', openaiPreset: 'custom',
    apiKeyOpenai: 'test', apiKeyGemini: 'other', threshold: 81, enabled: false });
  const storage = { aislop_settings: structuredClone(settings) };
  assert.deepEqual(await loadPopupSettings(storage, 'en-US'), settings);
  assert.deepEqual(storage.aislop_settings, settings);
  assert.equal((await loadPopupSettings({ aislop_stats: {} }, 'en-US')).provider, 'openai');
  assert.equal((await loadPopupSettings({ aislop_cache: {} }, 'en-US')).provider, 'openai');
});

test('switching languages preserves the saved provider and keys across restarts', async () => {
  const saved = normalizeSettings({ provider: 'jev', apiKeyJev: 'test', apiKeyGemini: 'other' });
  const storage = { aislop_settings: structuredClone(saved) };
  for (const uiLanguage of ['zh', 'en', 'auto']) {
    storage.uiLanguage = uiLanguage;
    assert.deepEqual(await loadPopupSettings(storage, 'en-US'), saved);
    assert.deepEqual(storage.aislop_settings, saved);
  }
});
