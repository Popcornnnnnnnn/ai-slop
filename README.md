**English** · [简体中文](README.zh-CN.md)

# SlopStamp

Real-time **SLOP stamp** Chrome Extension (Manifest V3) for **Xiaohongshu (RedNote)**, **Bilibili (B站)**, and **X (Twitter)**.

Bring one free **Google `gemini-decision-1`** (or TypeSafe `jev-latest`) API key, scroll through feeds and comment sections as usual, and watch **low-effort AI slop, commercial soft ads/sponsored promos, clickbait covers, zero-info fluff, shills, and engagement-bait templates** get slammed with a giant transparent **`SLOP`** rubber stamp (with crisp reason tags like `软广 / 标题党 / 洗稿 / 水评 / 托儿 / 引流` — while sparing high-effort AI creations and informative AI-assisted replies!). Complete with one-click peek (`掀开 / 盖回`), a live **page SLOP concentration meter**, optional synthesized rubber-stamp audio, and **screen-recording privacy blur**.

## Highlights

- **Anti-Slop, Not Anti-AI (Two-Track Scoring + Reason Tags)**:
  - **Comments Track**: Scores information delta vs zero-info fluff, shill roleplay, and spam links — high-signal technical/helpful replies stay `干净` even when drafted or structured with AI.
  - **Feeds Track**: Scores craft & sincerity vs soft ads, clickbait, and mass rehashes — high-effort AI films/demos stay `干净`, while human-filmed product promos and anxiety clickbait still get stamped **`SLOP · 软广`** / **`SLOP · 标题党`**.
- **Giant transparent `SLOP` rubber stamp**: Textured SVG ink filter, reason sub-tags (`软广 / 标题党 / 洗稿 / 水评 / 托儿 / 引流`), deterministic stamp tilt per card, zero-flicker DOM memoization, one-shot slam drop animation, and optional Web Audio stamp thump.
- **High-Throughput Token Pacing**: `350ms` viewport dwell debounce skips fast-scrolled cards, `8`-card feed / `12`-comment batching cuts RPM, and **text-first gray-zone image cascade** avoids burning TPM on obvious Bilibili/X cards (while **Xiaohongshu** stays multimodal cover-first). Global `MAX_CONCURRENT_API=2` pacing + live RPM/token/429 monitor in the popup.
- **Multimodal cover + copy scoring across 3 platforms**:
  - **Xiaohongshu**: Multimodal outer feed cards (cover + title) and level-1/2 comments.
  - **Bilibili (B站)**: Homepage (native layout & **BewlyCat / BewlyBewly** `#bewly` Shadow DOM), search, and sidebar video cards (local instant detection for official `cm.bilibili.com` ads + text-first detection & gray-zone cover/description recheck for Mac/PC/tech recommendation soft ads & sponsored tags) plus Shadow DOM comment threads & pinned 蓝链 commerce links.
  - **X (Twitter)**: Text-first timeline posts with gray-zone image recheck and reply-guy comment threads.
- **Automatic gray-zone deep recheck**: Borderline (`30%–70%`) cards still in view are queued slowly to inspect full post/video descriptions, `#tags`, or text-first post images (`1.8s–2.2s` jittered gap, `<= 10/min`, automatic 10-minute circuit breaker on verification/rate-limit signals).
- **Live SLOP Concentration HUD & Recording Mode**: Bottom-right live ratio pill (`SLOP 浓度 xx%`) plus a one-click privacy blur toggle that masks author avatars and names during screen recordings while leaving titles and stamps sharp.
- **Site-scoped popup**: Automatically focuses on the current site (`xiaohongshu.com`, `bilibili.com`, or `x.com`) with a one-click switch to view all platforms.

## Quick Install (30 Seconds)

1. Download and unzip the latest release ([`slopstamp-v0.4.3.zip`](https://github.com/Popcornnnnnnnn/ai-slop/releases/latest)), or clone this repository (`Popcornnnnnnnn/ai-slop`).
2. Open `chrome://extensions/` and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `ai-slop` folder.
4. Click the `SlopStamp` toolbar icon, create a free API key at [Google AI Studio](https://aistudio.google.com/apikey), paste it in, and save.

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
│   └── package-release.sh   # Verifies tests/secrets & builds clean dist/slopstamp-v*.zip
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

## License

[MIT](LICENSE)
