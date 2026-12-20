[English](README.md) · **简体中文**

# SlopStamp

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-%E7%AB%8B%E5%8D%B3%E5%AE%89%E8%A3%85-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)
[![开源社区: LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-FFB003?style=flat-square)](https://linux.do/)

支持 **小红书**、**B站 (Bilibili)** 与 **X (Twitter)** 的实时 **`SLOP` 印章** 浏览器扩展（Manifest V3，覆盖 Chrome / Edge / Opera / Firefox / macOS Safari）。

## 实机截图（真实原生页面 + 隐私打码）

| 小红书真实信息流 | B站原生搜索页（官方广告 / 软广 / 干货对比） |
| :---: | :---: |
| ![小红书真实截图](assets/screenshots/01-xiaohongshu-real.png) | ![B站原生截图](assets/screenshots/02-bilibili-real.png) |
| **X (Twitter) 真实信息流** | **v0.5.0 弹窗：免 Key 本地拦截 + 国内免梯免费 AI** |
| ![X真实截图](assets/screenshots/03-x-real.png) | ![v0.5.0弹窗截图](assets/screenshots/04-popup-cn-direct.png) |

**开箱即用，免翻墙直连**：
- **免 Key 本地基础模式**：装上不填任何 Key 就能直接生效，本地规则秒标 B站/小红书/X 官方广告、置顶带货领券蓝链与明显引流评论（零网络外发）。
- **国内免翻墙 AI 深度识别**：内置 **智谱 `GLM-4-Flash`（长期免费）**、**硅基流动**、**DeepSeek**、**阿里百炼 Qwen** 与任意 **OpenAI 兼容接口（豆包 / Ollama）** 预设，国内手机号 30 秒领免费 Key 即可直连；同时完整保留 **Google `gemini-decision-1`**（支持多模态封面联判）与 **TypeSafe `jev-latest`**。

正常刷首页信息流、视频推荐流与评论区，系统按 **“测水不测人”** 双轨口径自动识别 **低诚意 AI 洗稿 / 商业软广恰饭 / 夸张标题党 / 置顶蓝链 / 水军托儿 / 零信息废话**（同时**明确放行高诚意 AI 作品与有具体信息增量的 AI 辅助回复**），啪地盖上巨大的半透明红色 **`SLOP`** 橡胶大章并标注短因（`软广 / 标题党 / 洗稿 / 水评 / 托儿 / 引流`），支持一键「掀开 / 盖回」、页面 **SLOP 浓度悬浮条**、可选本地**盖章音效**与**录屏打码**。

## 核心特性

- **免 Key 开箱即用 + 国内免翻墙免费 AI**：
  - 未填 Key 时自动以**本地基础模式**运行，零配置拦截三平台明显广告、B站置顶带货蓝链与小红书引流评论。
  - 一键切换**智谱 `GLM-4-Flash`（免费）** / 硅基流动 / DeepSeek / 阿里百炼 / 自定义 OpenAI 兼容接口，也可切回 Google `gemini-decision-1` 或 TypeSafe `jev-latest`。

- **双轨判别「反垃圾不反 AI」+ 印章短因标签**：
  - **评论轨**：判「信息增量 vs 零信息废话/水军/引流」，有具体参数或报错实测哪怕 AI 润色也标 **`干净`**。
  - **主内容轨**：判「创作诚意 vs 商业软广/标题党/批量洗稿」，高水准 AI 短片或开源硬核实测照样标 **`干净`**，真人拍的软广和焦虑营销照盖 **`SLOP · 软广 / 标题党`**。
- **高刷防撞限流（省 5×–8× Token）**：`350ms` 视口停留防抖跳过狂滚卡片、`8` 卡 / `12` 评合批降低 RPM；**B 站 / X 文本先行 + 灰区补图复判**（小红书保留封面图首轮联判），叠加全局 `并发≤2` 与弹窗实时用量/429 监控。
- **巨大的透明 `SLOP` 橡胶大章**：内置 SVG 印泥斑驳滤镜、卡片短因副标、按卡片固定的随机倾斜角、零闪烁渲染缓存、首次命中拍落动效与可选 Web Audio「啪」盖章音效。
- **三大站点深度适配（含 B站 Shadow DOM 与商单规则）**：
  - **小红书**：首页/搜索卡片图文联判 + 一二级评论水军识别 + `30%–70%` 灰区慢速拉正文复判。
  - **B站 (Bilibili)**：首页（兼容原生与 **BewlyCat / BewlyBewly** `#bewly` Shadow DOM 改版桌面）/搜索/视频侧栏推荐卡片文本先行扫雷 + 灰区补封面/简介/标签复判（秒拦官方广告、苹果/数码软广推荐及活动 tag 恰饭），并穿透 `bili-comments` Shadow DOM 识别置顶商单蓝链与托儿水军评论。
  - **X (Twitter)**：信息流文本先行+灰区补图联判，以及评论区 AI reply-guy 识别。
- **灰区卡片（30%–70%）自动拉详情复判**：停留在视口内的灰区卡片自动慢速（详情抓取 `1.8s–2.2s` 随机间隔、每分钟上限 10 条、遇限流自动熔断 10 分钟）补充正文/简介/配图复判并覆盖缓存。
- **SLOP 浓度条 & 录屏打码**：右下角实时展示当前页面 `SLOP 浓度 xx%`；开启「录屏打码」可一键模糊博主/UP主头像与昵称，同时保持标题与 `SLOP` 大章清晰锐利。
- **分站点智能弹窗**：在小红书、B站或 X 页面点开弹窗默认只显示当前站点配置，点一下即可展开全部平台。

## 30 秒快速安装

### 方式一：商店一键安装（Chrome / Edge / Arc / Brave / Opera）

1. **Chrome 等 Chromium 浏览器**：前往 **[Chrome Web Store · SlopStamp](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)** 一键安装（Edge 用户亦可在 Microsoft Edge 扩展商店或用下方离线包直接加载，免翻墙）。
2. **装上即用**：不填 Key 即可自动运行「本地基础模式」，秒标官方广告与置顶带货蓝链。
3. **解锁 AI 深度识别（免翻墙免费）**：点击浏览器右上角 `SlopStamp` 图标，在默认「国内直连」标签下选 **智谱 GLM-4-Flash（长期免费）**（或硅基流动 / DeepSeek / 阿里百炼），点右上角「免费领 Key ↗」粘贴保存即可；有海外网络也可切换至 `Gemini Decision` 体验多模态封面联判。

### 方式二：离线包 / 其他浏览器（Edge / Firefox / macOS Safari）

1. 在 [GitHub Releases](https://github.com/Popcornnnnnnnn/ai-slop/releases/latest) 下载对应安装包（Chrome / Edge / Opera 用 `slopstamp-v*.zip`，Firefox 用 `slopstamp-firefox-v*.zip`），或克隆本仓库（`Popcornnnnnnnn/ai-slop`）。
2. **Chrome / Edge / Opera**：打开 `edge://extensions/`（或 `chrome://extensions/`），开启 **开发者模式**，点击 **加载解压缩的扩展**，选中解压目录。
3. **Firefox**：在 `about:debugging` 加载 Firefox 包（或待 AMO 过审后直装），在弹窗中点击「一键授予站点访问权限」。
4. **macOS Safari**：在 Xcode 中打开 [`safari/SlopStamp/SlopStamp.xcodeproj`](safari/SlopStamp/SlopStamp.xcodeproj) 构建安装（或待 Mac App Store 过审后直装）。
5. 装好即享免 Key 本地广告拦截；点插件图标填入免费国内 Key（或 Google AI Studio Key）即可开启完整 AI 判别。

## 打包与自测

```bash
./scripts/package-release.sh
```

脚本会自动运行全部单元测试与语法检查、校验不含 `local-config.json` 或硬编码密钥，并同步输出干净的 Chromium 包（`dist/slopstamp-v<version>.zip`）与 Firefox AMO 包（`dist/slopstamp-firefox-v<version>.zip`）。开发期如需免重复输入 Key，可在本地根目录放置被 `.gitignore` 忽略的 `local-config.json`（参考 `local-config.example.json`）。隐私与数据声明见 [PRIVACY.md](PRIVACY.md)。

## 新增站点渠道（3 步模板）

1. 在 `core/channel-registry.js` 新增站点定义、开关选项与判定口径；
2. 新建 `channels/<site>.js` 调用 `window.AiSlopEngine.registerChannel(...)`；
3. 在 `manifest.json` 追加站点权限与 `content_scripts` 映射。

后续计划：知乎 · 微博。

## 开源社区与协议

- **Chrome Web Store**：[SlopStamp](https://chromewebstore.google.com/detail/slopstamp/hhikcjbcchcnapdbiacnopnbojhpaogk)
- **开源社区**：[LINUX DO](https://linux.do/)
- **开源协议**：[MIT](LICENSE)
