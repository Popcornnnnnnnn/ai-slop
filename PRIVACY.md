# Privacy Policy — SlopStamp

Effective date: December 20, 2026

**SlopStamp** is an open-source browser extension (zero-key local ad/spam rules + bring-your-own-key AI) maintained under the MIT License at [Popcornnnnnnnn/ai-slop](https://github.com/Popcornnnnnnnn/ai-slop).

## Zero Developer Data Collection

- **No developer servers**: SlopStamp runs no backend server, analytics service, telemetry pipeline, advertising SDK, or user account system.
- **No collection, sale, or sharing**: The developer never receives, accesses, collects, stores, sells, or transfers any personal information, browsing history, credentials, or page content.

## How Data Is Processed (Zero-Key Local Mode & BYOK Direct Requests)

When enabled by the user on supported sites (`xiaohongshu.com`, `bilibili.com`, `x.com`, `twitter.com`):

1. **Zero-key local basic mode (no network)**: Without an API key, SlopStamp runs deterministic local DOM/text rules strictly inside your browser to flag official ads, commercial coupon links, and obvious spam/funnel comments. Zero page data leaves your device.
2. **Optional BYOK direct API transmission**: If you configure your own API key, visible post/video card text, author display snippets needed for spam classification, and (when using Gemini Decision 1) downscaled cover/media thumbnails (`<= 120 KB`, WebP/JPEG) are sent directly from your browser to the AI inference endpoint you select:
   - Domestic / OpenAI-compatible endpoints you choose (built-in presets: Zhipu `open.bigmodel.cn`, SiliconFlow `api.siliconflow.cn`, DeepSeek `api.deepseek.com`, Alibaba DashScope `dashscope.aliyuncs.com`, or your custom OpenAI-compatible URL),
   - Google Gemini API (`https://generativelanguage.googleapis.com`), or
   - TypeSafe AI API (`https://api.typesafe.ai`).
3. **Local browser storage only**: Your BYOK API key, extension toggles, aggregate local counters, and verdict cache are stored strictly in browser local storage (`chrome.storage.local`) on your device. You can clear all cached verdicts and counters anytime via **"清空本地缓存与统计"** in the popup, or delete everything by uninstalling the extension.
4. **Local privacy blur**: The optional screen-recording blur blurs avatars and usernames purely in local browser CSS and never modifies or uploads blurred elements.

## Contact & Support

For questions, bug reports, or privacy inquiries, please open an issue at:
https://github.com/Popcornnnnnnnn/ai-slop/issues

---

## 隐私声明摘要（中文）

- **零开发者服务端 / 零数据回传**：SlopStamp 不设任何开发者服务器、统计埋点或账号体系，开发者不会接收、存储、出售或向第三方转让你的任何数据。
- **免 Key 本地基础模式（零外发）**：未填写 API Key 时，插件仅在本地浏览器用规则识别官方广告、带货蓝链与明显引流评论，不发送任何网络请求。
- **BYOK 直连模型接口**：当你自行填入 API Key 后，插件仅在受支持站点（小红书、B站、`x.com` / `twitter.com`）启用时，将当前页面可见的帖文/视频标题文案（以及使用 Gemini 时的压缩缩略图 `<= 120 KB`）直接从本地浏览器发往你自己选择的国内直连模型接口（智谱 / 硅基流动 / DeepSeek / 阿里百炼 / 自定义 OpenAI 兼容地址）、Google Gemini API 或 TypeSafe API。
- **纯本地存储与本地打码**：你的 API Key、配置开关、计数统计与判别缓存仅保存在本机浏览器的 `chrome.storage.local`；录屏打码仅通过本地 CSS filter 实现，可在弹窗一键清空缓存或卸载即焚。
