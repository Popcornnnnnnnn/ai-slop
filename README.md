**English** · [简体中文](README.zh-CN.md)

# SlopStamp

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install%20Now-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)
[![Community: LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-FFB003?style=flat-square)](https://linux.do/)

Real-time **SLOP stamp** browser extension (Manifest V3 — Chrome / Edge / Opera / Firefox / macOS Safari) for **Xiaohongshu (RedNote)**, **Bilibili (B站)**, and **X (Twitter)**.

## Screenshots (Real Native UI, Privacy-Blurred)

| Xiaohongshu (小红书) | Bilibili (B站) |
| :---: | :---: |
| ![Xiaohongshu real feed](assets/screenshots/01-xiaohongshu-real.png) | ![Bilibili real feed](assets/screenshots/02-bilibili-real.png) |
| **X (Twitter)** | **Popup** |
| ![X real feed](assets/screenshots/03-x-en.png) | ![English popup](assets/screenshots/04-popup-en.png) |

Works out of the box with **zero-key local ad/coupon/spam rules**, and unlocks full AI soft-ad & clickbait detection with either **free China-direct OpenAI-compatible models** (**Zhipu `GLM-4-Flash` free tier**, **SiliconFlow**, **DeepSeek**, **Alibaba DashScope**, or any custom `/chat/completions` endpoint including Ollama) or **Google `gemini-decision-1`** (multimodal cover + text) / **TypeSafe `jev-latest`**. Scroll through feeds and comment sections as usual and watch **low-effort AI slop, commercial soft ads/sponsored promos, clickbait covers, zero-info fluff, shills, and engagement-bait templates** get slammed with a giant transparent **`SLOP`** rubber stamp (with crisp reason tags like `PROMO / CLICKBAIT / REHASH / FLUFF / SHILL / SPAM` — while sparing high-effort AI creations and informative AI-assisted replies!). Complete with one-click peek (`Peek / Cover`), a live **page SLOP concentration meter**, optional synthesized rubber-stamp audio, and **screen-recording privacy blur**.

## Highlights

- **English and Chinese UI**: Follows the browser language, with a manual switch in the popup.
- **Zero-Key Local Mode + China-Direct Free AI (No VPN Needed)**:
  - Works immediately without an API key via local rules covering official ads, pinned Bilibili commerce/coupon links, Xiaohongshu ad cards & funnel spam, and promoted X posts.
  - Built-in presets for **Zhipu `GLM-4-Flash` (free)**, **SiliconFlow**, **DeepSeek**, **Alibaba DashScope Qwen**, and custom OpenAI-compatible endpoints alongside **Google `gemini-decision-1`** and **TypeSafe `jev-latest`**.

- **Anti-Slop, Not Anti-AI (Two-Track Scoring + Reason Tags)**:
  - **Comments Track**: Scores information delta vs zero-info fluff, shill roleplay, and spam links — high-signal technical/helpful replies stay `CLEAN` even when drafted or structured with AI.
  - **Feeds Track**: Scores craft & sincerity vs soft ads, clickbait, and mass rehashes — high-effort AI films/demos stay `CLEAN`, while human-filmed product promos and anxiety clickbait still get stamped **`SLOP · PROMO`** / **`SLOP · CLICKBAIT`**.
- **Giant transparent `SLOP` rubber stamp**: Textured SVG ink filter, reason sub-tags (`PROMO / CLICKBAIT / REHASH / FLUFF / SHILL / SPAM`), deterministic stamp tilt per card, zero-flicker DOM memoization, one-shot slam drop animation, and optional Web Audio stamp thump.
- **High-Throughput Token Pacing**: `350ms` viewport dwell debounce skips fast-scrolled cards, `8`-card feed / `12`-comment batching cuts RPM, and **text-first gray-zone image cascade** avoids burning TPM on obvious Bilibili/X cards (while **Xiaohongshu** stays multimodal cover-first). Global `MAX_CONCURRENT_API=2` pacing + live RPM/token/429 monitor in the popup.
- **Multimodal cover + copy scoring across 3 platforms**:
  - **Xiaohongshu**: Multimodal outer feed cards (cover + title) and level-1/2 comments.
  - **Bilibili (B站)**: Homepage (native layout & **BewlyCat / BewlyBewly** `#bewly` Shadow DOM), search, and sidebar video cards (local instant detection for official `cm.bilibili.com` ads + text-first detection & gray-zone cover/description recheck for Mac/PC/tech recommendation soft ads & sponsored tags) plus Shadow DOM comment threads & pinned 蓝链 commerce links.
  - **X (Twitter)**: Text-first timeline posts with gray-zone image recheck and reply-guy comment threads.
- **Automatic gray-zone deep recheck**: Borderline (`30%–70%`) cards still in view are queued slowly to inspect full post/video descriptions, `#tags`, or text-first post images (`1.8s–2.2s` jittered gap, `<= 10/min`, automatic 10-minute circuit breaker on verification/rate-limit signals).
- **Live SLOP Concentration HUD & Recording Mode**: Bottom-right live ratio pill (`SLOP xx%`) plus a one-click privacy blur toggle that masks author avatars and names during screen recordings while leaving titles and stamps sharp.
- **Site-scoped popup**: Automatically focuses on the current site (`xiaohongshu.com`, `bilibili.com`, or `x.com`) with a one-click switch to view all platforms.

## Quick Install (30 Seconds)

### Option A — Chrome Web Store (Recommended for Chrome / Edge / Arc / Brave / Opera)

1. Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)** (zero-key local ad/coupon rules activate immediately).
2. Click the `SlopStamp` toolbar icon to unlock full AI detection: pick a free China-direct preset (**Zhipu `GLM-4-Flash`**, SiliconFlow, DeepSeek, DashScope, or custom OpenAI-compatible URL) or switch to **Gemini Decision** ([Google AI Studio](https://aistudio.google.com/apikey)) for multimodal scoring.

### Option B — Manual / Other Browsers (Edge / Firefox / macOS Safari)

1. Download the latest release from [GitHub Releases](https://github.com/Popcornnnnnnnn/ai-slop/releases/latest) (`slopstamp-v*.zip` for Chrome/Edge/Opera, `slopstamp-firefox-v*.zip` for Firefox), or clone this repository (`Popcornnnnnnnn/ai-slop`).
2. **Chrome / Edge / Opera**: Open `chrome://extensions/` (or `edge://extensions/`), enable **Developer mode**, click **Load unpacked**, and select the unzipped folder.
3. **Firefox**: Load the Firefox package in `about:debugging` (or install from Firefox AMO once approved) and click the one-click host-permission button in the popup.
4. **macOS Safari**: Open [`safari/SlopStamp/SlopStamp.xcodeproj`](safari/SlopStamp/SlopStamp.xcodeproj) in Xcode to build the macOS Safari Web Extension app (or install via Mac App Store once approved).
5. Click the `SlopStamp` toolbar icon, paste your free [Google AI Studio](https://aistudio.google.com/apikey) API key, and save.

## Project Structure

```text
ai-slop/
├── manifest.json            # Chrome MV3 manifest & hot-reinject permissions
├── background.js            # Queue batching, image fetcher/resizer, cache & auto-reinject
├── popup.html / popup.js    # Site-focused popup controls & live call diagnostics
├── core/
│   ├── channel-registry.js  # Platform definitions, prompts & formatting
│   ├── decision-api.js      # Gemini Decision 1 & TypeSafe Jev client
│   ├── overlay-engine.js    # Stamp renderer, Web Audio, meter & gray-zone queue
│   └── overlay.css          # SLOP stamp, masonry-safe positioning & privacy blur CSS
├── channels/
│   ├── x.js                 # X (Twitter) adapter
│   ├── xiaohongshu.js       # Xiaohongshu (RedNote) adapter & SSR detail parser
│   └── bilibili.js          # Bilibili feed, Shadow DOM comment & view/detail adapter
├── scripts/
│   └── package-release.sh   # Verifies tests/secrets & builds Chromium + Firefox release zips
├── safari/
│   └── SlopStamp/           # macOS Safari Web Extension Xcode project
└── tests/
    └── ai-slop.test.mjs     # Unit & static safety test suite
```

## Privacy & Local Development

- Your API key and verdict cache stay strictly inside your browser's `chrome.storage.local` (no developer backend, analytics, or third-party proxy server — see [PRIVACY.md](PRIVACY.md)).
- For local developer convenience, `local-config.json` (gitignored, schema in `local-config.example.json`) pre-populates keys only on unpacked local reloads and is excluded by `.gitignore` and release packaging.
- Build a clean distribution zip and run checks:

```bash
./scripts/package-release.sh
```

## Adding a New Platform (3 Steps)

1. Register platform metadata, options, and rubrics in `core/channel-registry.js`.
2. Add `channels/<site>.js` calling `window.AiSlopEngine.registerChannel(...)`.
3. Add host permissions and a `content_scripts` entry in `manifest.json`.

Planned next: Zhihu · Weibo.

## Community & License

- **Chrome Web Store:** [SlopStamp](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)
- **Community:** [LINUX DO](https://linux.do/)
- **License:** [MIT](LICENSE)
