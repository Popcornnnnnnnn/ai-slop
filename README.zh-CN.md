[English](README.md) · **简体中文**

# SlopStamp

支持 **小红书** 与 **X (Twitter)** 的实时 **`SLOP` 印章** Chrome 扩展（Manifest V3）。

只需填入一份免费的 **Google `gemini-decision-1`**（或 TypeSafe `jev-latest`）API Key，正常刷首页信息流与评论区，系统会自动识别 **AI 洗稿 / AI 生图封面 / 夸张标题党 / 水军托儿 / 引流软广**，并啪地盖上一个巨大的半透明红色 **`SLOP`** 印章，支持一键「掀开 / 盖回」、页面 **SLOP 浓度悬浮条**、可选本地**盖章音效**与**录屏打码**。

## 核心特性

- **巨大的透明 `SLOP` 橡胶大章**：内置 SVG 印泥斑驳滤镜、按卡片固定的随机倾斜角、零闪烁渲染缓存、首次命中拍落动效与可选 Web Audio「啪」盖章音效。
- **图文多模态联判**：借助 `gemini-decision-1`（`resolution: "low"`，输出 token 为 `0`），同时看帖子标题/正文与封面配图。
- **灰区卡片（30%–70%）自动拉正文复判**：小红书外层卡片落入灰区且仍停留在视口内时，后台自动单并发慢速（`1.8s–2.2s` 随机间隔、每分钟上限 10 篇、遇风控自动熔断 10 分钟）补抓笔记完整正文与 `#话题` 标签复判并覆盖缓存。
- **SLOP 浓度条 & 录屏打码**：右下角实时展示当前页面 `SLOP 浓度 xx%`；开启「录屏打码」可一键模糊博主头像与昵称，同时保持标题与 `SLOP` 大章清晰锐利。
- **分站点智能弹窗**：在小红书页面点开弹窗默认只显示小红书配置，在 X 页面只显示 X 配置，点一下即可展开全部平台。

## 30 秒快速安装

1. 下载并解压最新 Release 包（[`slopstamp-v0.3.0.zip`](https://github.com/Popcornnnnnnnn/ai-slop/releases/latest)），或克隆本仓库（`Popcornnnnnnnn/ai-slop`）。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选中 `ai-slop` 文件夹。
4. 点击浏览器右上角 `SlopStamp` 图标，前往 [Google AI Studio](https://aistudio.google.com/apikey) 免费创建并粘贴 API Key，点保存即可开始使用。

## 打包与自测

```bash
./scripts/package-release.sh
```

脚本会自动运行全部单元测试与语法检查、校验不含 `local-config.json` 或硬编码密钥，并输出干净的 `dist/slopstamp-v<version>.zip`。开发期如需免重复输入 Key，可在本地根目录放置被 `.gitignore` 忽略的 `local-config.json`（参考 `local-config.example.json`）。隐私与数据声明见 [PRIVACY.md](PRIVACY.md)。

## 新增站点渠道（3 步模板）

1. 在 `core/channel-registry.js` 新增站点定义、开关选项与判定口径；
2. 新建 `channels/<site>.js` 调用 `window.AiSlopEngine.registerChannel(...)`；
3. 在 `manifest.json` 追加站点权限与 `content_scripts` 映射。

后续计划：知乎 · B 站 · 微博。

## 开源协议

[MIT](LICENSE)
