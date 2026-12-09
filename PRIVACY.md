# Privacy Policy — SlopStamp

Effective date: December 9, 2026

**SlopStamp** is an open-source, bring-your-own-key (BYOK) Chrome extension maintained under the MIT License at [Popcornnnnnnnn/ai-slop](https://github.com/Popcornnnnnnnn/ai-slop).

## Zero Developer Data Collection

- **No developer servers**: SlopStamp runs no backend server, analytics service, telemetry pipeline, advertising SDK, or user account system.
- **No collection, sale, or sharing**: The developer never receives, accesses, collects, stores, sells, or transfers any personal information, browsing history, credentials, or page content.

## How Data Is Processed (BYOK Direct Requests)

When enabled by the user on supported sites (`xiaohongshu.com`, `bilibili.com`, `x.com`, `twitter.com`):

1. **Visible feed/comment analysis**: The extension reads visible post/video card text, author display snippets needed for spam classification, and downscaled cover/media thumbnails (`<= 120 KB`, WebP/JPEG) on the active supported tab.
2. **Direct user-authorized API transmission**: Those visible snippets and downscaled thumbnails are sent directly from your browser to the AI inference endpoint you select and authenticate with your own API key:
   - Google Gemini API (`https://generativelanguage.googleapis.com`), or
   - TypeSafe AI API (`https://api.typesafe.ai`).
3. **Local browser storage only**: Your BYOK API key, extension toggles, aggregate local counters, and verdict cache are stored strictly in Chrome's local storage (`chrome.storage.local`) on your device. You can clear all cached verdicts and counters anytime via **"清空本地缓存与统计"** in the popup, or delete everything by uninstalling the extension.
4. **Local privacy blur**: The optional screen-recording blur blurs avatars and usernames purely in local browser CSS and never modifies or uploads blurred elements.

## Contact & Support

For questions, bug reports, or privacy inquiries, please open an issue at:
https://github.com/Popcornnnnnnnn/ai-slop/issues

---

## 隐私声明摘要（中文）

- **零开发者服务端 / 零数据回传**：SlopStamp 不设任何开发者服务器、统计埋点或账号体系，开发者不会接收、存储、出售或向第三方转让你的任何数据。
- **BYOK 直连模型接口**：插件仅在受支持站点（小红书、B站、`x.com` / `twitter.com`）启用时，将当前页面可见的帖文/视频标题文案与压缩后的封面/配图缩略图（`<= 120 KB`）直接从本地浏览器发往你自己配置并填入 Key 的 Google Gemini API 或 TypeSafe API。
- **纯本地存储与本地打码**：你的 API Key、配置开关、计数统计与判别缓存仅保存在本机浏览器的 `chrome.storage.local`；录屏打码仅通过本地 CSS filter 实现，可在弹窗一键清空缓存或卸载即焚。
