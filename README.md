**English** · [简体中文](README.zh-CN.md)

# SlopStamp

Real-time **SLOP stamp** Chrome Extension (Manifest V3) for **Xiaohongshu (RedNote)** and **X (Twitter)**.

Bring one free **Google `gemini-decision-1`** (or TypeSafe `jev-latest`) API key, scroll through feeds and comment sections as usual, and watch **AI Slop, clickbait covers, shills, and engagement-bait templates** get slammed with a giant transparent **`SLOP`** rubber stamp — complete with one-click peek (`掀开 / 盖回`), a live **page SLOP concentration meter**, optional synthesized rubber-stamp audio, and **screen-recording privacy blur**.

## Highlights

- **Giant transparent `SLOP` rubber stamp**: Textured SVG ink filter, deterministic stamp tilt per card, zero-flicker DOM memoization, one-shot slam drop animation, and optional Web Audio stamp thump.
- **Multimodal cover + copy scoring**: Uses `gemini-decision-1` (`resolution: "low"`, zero output tokens) on Xiaohongshu outer feed cards and X timeline images to catch AI covers, clickbait posters, soft ads, and shill replies.
- **Automatic gray-zone deep recheck**: Xiaohongshu feed cards scoring in the `30%–70%` gray zone are serially checked against their full note body & `#tags` under strict rate limits (`1.8s–2.2s` jittered gap, `<= 10/min`, automatic 10-minute circuit breaker on verification/rate-limit signals).
- **Live SLOP Concentration HUD & Recording Mode**: Bottom-right live ratio pill (`SLOP 浓度 xx%`) plus a one-click privacy blur toggle that masks author avatars and names during screen recordings while leaving titles and stamps sharp.
- **Site-scoped popup**: Shows only Xiaohongshu toggles on `xiaohongshu.com` or X toggles on `x.com` (with one-click switch to all platforms).

## Quick Install (30 Seconds)

1. Download and unzip the latest release ([`slopstamp-v0.3.0.zip`](https://github.com/Popcornnnnnnnn/ai-slop/releases/latest)), or clone this repository (`Popcornnnnnnnn/ai-slop`).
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
│   └── xiaohongshu.js       # Xiaohongshu (RedNote) adapter & SSR detail parser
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

Planned next: Zhihu · Bilibili · Weibo.

## License

[MIT](LICENSE)
