/**
 * Single source of truth for all supported platform channels.
 * To add a new channel later:
 *   1. Add an entry to CHANNELS below
 *   2. Add channels/<id>.js adapter calling window.AiSlopEngine.registerChannel(...)
 *   3. Add its content_scripts entry in manifest.json
 */

export const CHANNELS = {
  x: {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X',
    hosts: ['x.com', 'twitter.com'],
    defaultEnabled: true,
    options: [
      { key: 'scanReplies', label: '自动扫描帖子评论区（推荐）', default: true },
      { key: 'scanFeed', label: '扫描首页/个人页信息流（含配图多模态）', default: true }
    ],
    promptInstructions: [
      '判断这条 X (Twitter) 回复/帖子是不是由 AI 自动生成、AI 辅助润色批量养号刷互动，或模板水军/硬广（AI Slop / Bot）。',
      '重点识别信号：',
      '1) 蓝V账号机械复述原帖概念+工整转折/泛赞/安全废话（如“确实…不过也要看…”“换个名字就不算了？”），或跨话题泛情绪点评结尾必带1个无关装饰 emoji；',
      '2) 英文 reply-guy 套话（如 "Great point! This highlights...", "So true, real progress comes from..."）或用破折号拼接的标准大模型腔；',
      '3) 千篇一律水军模板（如“点赞支持！”“为你的推文点个赞！”“互关”或硬广导流）。',
      '重要防误伤（以下通常属于真实人类，请判低分）：',
      '1) 无总结结构的直球追问、吐槽、口语俚语、粗口、打字错别字；',
      '2) 具体的个人实测细节、报错求助、价格/竞品对比、反对质疑；',
      '3) @grok 或 @bot 等工具调用指令，以及纯表情/玩梗短回复。'
    ].join('\n'),
    promptCategories: {
      human: '真实人类：直球提问/吐槽/玩梗/具体实测经验/质疑反驳/@grok或@bot指令',
      likely_ai: '疑似 AI 辅助养号：蓝V短句换词复述原帖、泛赞安全废话、伪网感点评配无关 emoji',
      ai_slop: '典型 AI Slop / 脚本水军：三段式大模型腔、英文 reply-guy 模板、重复点赞/互关/硬广'
    },
    feedPromptInstructions: [
      '判断这条 X (Twitter) 首页/个人页信息流帖子（结合正文与配图）是不是 AI Slop / 垃圾营销号内容。',
      '重点识别信号（全抓口径）：',
      '1) AI 生图/过度磨皮塑料感配图、AI 生成/洗稿长线程、模板化批量养号互刷、开头/结尾套路总结腔；',
      '2) 夸张标题党、制造焦虑或暴富/吓人噱头、诱导互动与收藏转发（如“评论区扣1”“转发+关注领Prompt/PDF”“99%的人不知道”）；',
      '3) 软广带货、隐形赞助、课程/AI工具/币圈引流吹捧与私域导流账号。',
      '重要防误伤（以下属于真实创作者或正常用户日常内容，请判低分）：',
      '1) 具体一手开发/产品实测、真实报错与技术讨论、严肃新闻或原创观点；',
      '2) 真实生活随手拍、未精修截图、直球吐槽、玩梗搞笑、情绪宣泄且无任何营销导流意图。'
    ].join('\n'),
    feedPromptCategories: {
      human: '真实人类：一手实测/技术讨论/日常随手拍/真实新闻或无营销吐槽玩梗',
      likely_ai: '疑似标题党/轻度营销：情绪煽动标题、轻微模板化整理或潜在推广',
      ai_slop: '典型 AI Slop/标题党/引流软广：AI 生图洗稿、诱导互动领资料、软广卖课或矩阵号套路'
    },
    formatContext(context) {
      const postText = typeof context === 'string' ? context : context?.postText;
      return postText ? `所属原帖上下文:\n${String(postText).slice(0, 1000)}` : '';
    },
    formatItem(item, tag) {
      const prefix = tag ? `[${tag}] ` : '';
      if (item.kind === 'feed') {
        const mediaLabel = item.imageData
          ? '见下方附带配图'
          : (item.hasMedia ? '有(未附图像)' : '无');
        return (
          `${prefix}[信息流帖子] 显示名: ${item.displayName || '(空)'} | @${item.handle || 'unknown'} | 蓝V: ${item.blueVerified ? '是' : '否'} | 配图: ${mediaLabel}\n` +
          `    正文: ${String(item.text || '(无文字)').slice(0, 500)}`
        );
      }
      return (
        `${prefix}显示名: ${item.displayName || '(空)'} | @${item.handle || 'unknown'} | 蓝V: ${item.blueVerified ? '是' : '否'} | 附带媒体: ${item.hasMedia ? '是' : '否'}\n` +
        `    正文: ${String(item.text || '(无文字)').slice(0, 500)}`
      );
    }
  },

  xiaohongshu: {
    id: 'xiaohongshu',
    name: '小红书',
    shortName: '小红书',
    hosts: ['xiaohongshu.com'],
    defaultEnabled: true,
    options: [
      { key: 'scanParentComments', label: '自动扫描笔记一级评论', default: true },
      { key: 'scanSubComments', label: '也扫描展开的二级子回复（抓水军托儿）', default: true },
      { key: 'scanFeed', label: '扫描首页/搜索外层帖子卡片（图文多模态）', default: true },
      { key: 'deepCheckGrayZone', label: '灰区卡片（30%–70%）慢速拉正文复判', default: true }
    ],
    promptInstructions: [
      '判断这条小红书评论是不是由 AI 自动生成、AI 辅助批量刷评、水军托儿（自问自答/演戏种草）或私域引流模板（AI Slop / Bot）。',
      '重点识别信号：',
      '1) 脱离具体细节的 AI 总结腔/复述原笔记（如“说得太透彻了，确实…不过也要结合自身情况…”“看完真的深有感触…”）；',
      '2) 水军托儿/矩阵号话术（如“姐妹我也刚入同款没踩雷”“蹲个店铺/求链接”且毫无具体型号或体验细节、自导自演一唱一和）；',
      '3) 引流模板或机械吹捧（如“看我主页/私信发你/滴滴/平替找我”“必须点赞支持”“宝藏博主加油”）。',
      '重要防误伤（以下属于真实小红书用户发言，请判低分）：',
      '1) 原生社区口语短评、玩梗、吃瓜或直球吐槽（如“蹲”“码住”“插眼”“笑死”“避雷了”“真的假的”“太真实了”）；',
      '2) 具体真实体验、明确价格/地区/型号/踩坑细节、争论反驳或错别字；',
      '3) 纯表情包、图片评论或简短情绪感叹。'
    ].join('\n'),
    promptCategories: {
      human: '真实人类：小红书原生口语短评（蹲/码住/笑死）、具体体验与踩坑细节、真实质疑/争论',
      likely_ai: '疑似 AI 辅助/半水军：空泛复述笔记+客套转折、无细节的“同款真好用/求链接”疑似托儿',
      ai_slop: '典型 AI Slop / 刷评水军：模板化三段式大道理、批量赞美/互暖、私域引流或硬广话术'
    },
    feedPromptInstructions: [
      '判断这条小红书首页/搜索外层笔记卡片（结合标题与封面图）是不是 AI Slop / 夸张标题党 / 引流软广（全抓）。',
      '重点识别信号：',
      '1) AI 生图封面、AI 网红脸/过度磨皮塑料质感、大字报排版 AI 批量洗稿封面、模板化矩阵起号；',
      '2) 夸张标题党、制造焦虑或绝对化噱头（如“后悔没早知道”“月入过万”“全网最全保姆级/封神”“别再xx了”搭配营销风商业海报封面）；',
      '3) 软广种草、隐形品牌推广、课程/副业/减肥/医美引流、套路化“姐妹按头安利/平替神仙好物/评论区扣1/看主页”。',
      '重要防误伤（以下属于真实小红书用户正常分享，请判低分）：',
      '1) 真实日常生活随手拍、未精修原生照片、自然光景/美食/宠物/穿搭实拍；',
      '2) 真诚个人求助/吐槽/玩梗、无商业吹捧的具体体验/避坑实测记录。',
      '若提供了“完整正文”和“标签”，请结合正文排查 AI 清单式洗稿、隐晦软广种草/导流话术或堆砌引流标签，若正文细节真实具体则降为低分。'
    ].join('\n'),
    feedPromptCategories: {
      human: '真实人类：原生日常随手拍、真诚生活记录/求助/吐槽或无推广实测',
      likely_ai: '疑似标题党/轻度软广：情绪夸张标题、过度精修种草风或疑似营销封面',
      ai_slop: '典型 AI 封面/洗稿/标题党/引流软广：AI 生成图、大字报焦虑营销、矩阵号或软广种草'
    },
    formatContext(context) {
      if (!context) return '';
      if (typeof context === 'string') return `所属小红书笔记上下文:\n${context.slice(0, 1000)}`;
      const lines = [];
      if (context.noteTitle) lines.push(`笔记标题: ${String(context.noteTitle).slice(0, 200)}`);
      if (context.noteDesc) lines.push(`笔记正文: ${String(context.noteDesc).slice(0, 800)}`);
      return lines.length > 0 ? `所属小红书笔记上下文:\n${lines.join('\n')}` : '';
    },
    formatItem(item, tag) {
      const prefix = tag ? `[${tag}] ` : '';
      if (item.kind === 'feed') {
        const coverLabel = item.imageData
          ? '见下方附带封面图'
          : (item.hasMedia ? '有(未附图像)' : '无');
        const hasDetail = Boolean(item.detailText || (Array.isArray(item.tags) && item.tags.length > 0));
        const headerTag = hasDetail ? '[外层笔记卡片·含正文复判]' : '[外层笔记卡片]';
        const meta = [`作者: ${item.authorName || '(空)'}`, `点赞: ${item.likes || '未知'}`, `封面图: ${coverLabel}`];
        if (hasDetail) {
          if (item.noteType) meta.push(`类型: ${item.noteType}`);
          if (item.imageCount) meta.push(`图数: ${item.imageCount}`);
          if (item.ipLocation) meta.push(`IP: ${item.ipLocation}`);
          if (item.collectCount) meta.push(`收藏: ${item.collectCount}`);
          if (item.commentCount) meta.push(`评论: ${item.commentCount}`);
        }
        const lines = [
          `${prefix}${headerTag} ${meta.join(' | ')}`,
          `    标题: ${String(item.text || '(无标题)').slice(0, 300)}`
        ];
        if (Array.isArray(item.tags) && item.tags.length > 0) {
          lines.push(`    标签: ${item.tags.slice(0, 12).map(t => `#${t}`).join(' ')}`);
        }
        if (item.detailText) {
          lines.push(`    完整正文: ${String(item.detailText).slice(0, 1200)}`);
        }
        return lines.join('\n');
      }
      return (
        `${prefix}昵称: ${item.authorName || '(空)'} | 层级: ${item.isSubComment ? '二级回复' : '一级评论'} | IP: ${item.location || '未知'} | 附图: ${item.hasMedia ? '是' : '否'}\n` +
        `    评论: ${String(item.text || '(无文字)').slice(0, 500)}`
      );
    }
  },

  bilibili: {
    id: 'bilibili',
    name: 'B站 (Bilibili)',
    shortName: 'B站',
    hosts: ['bilibili.com'],
    defaultEnabled: true,
    options: [
      { key: 'scanFeed', label: '扫描首页/搜索/推荐视频卡片（重点抓软广恰饭）', default: true },
      { key: 'scanComments', label: '扫描视频评论区（置顶蓝链/托儿/回复）', default: true },
      { key: 'deepCheckGrayZone', label: '灰区视频自动拉简介与标签复判（防隐形商单）', default: true }
    ],
    promptInstructions: [
      '判断这条 B站 (Bilibili) 视频评论/回复是不是商业推广置顶蓝链、商单托儿水军（演戏吹产品/求购买链接）、抽奖引流或 AI 批量刷评（AI Slop / Shill）。',
      '重点识别信号：',
      '1) 评论区置顶/非置顶带货蓝链、短链跳转（b23.tv / 领券 / 下单 / 评论区置顶链接 / 抽XX）；',
      '2) 水军托儿假装真实用户吹捧评测里的电脑/数码/品牌/软件（如“正好想买这台电脑闭眼冲了”“用了半年真香求链接”“感谢UP主推荐已下单”）且毫无真实踩坑对比；',
      '3) 脱离视频细节的 AI 三段式总结评论或无关复制粘贴水贴/互粉话术。',
      '重要防误伤（以下属于真实 B站用户发言，请判低分）：',
      '1) 吐槽UP主恰饭/广告/标题党（如“防不胜防”“又恰了多少”“还以为真是干货”）、空降坐标、玩梗、弹幕体吐槽；',
      '2) 真实硬件/购买使用反馈、挑毛病/对比缺点、具体配置报错或预算追问；',
      '3) 纯 B站表情（如[笑哭][doge]）及简短情绪感叹。'
    ].join('\n'),
    promptCategories: {
      human: '真实B站用户：吐槽恰饭/空降坐标/玩梗/真实使用缺点对比/短句追问',
      likely_ai: '疑似托儿/半水军：空泛附和吹捧产品、无细节复述视频或疑似引导看置顶链接',
      ai_slop: '典型商单/水军/AI Slop：带货蓝链/短链抽奖引流、演戏吹品牌产品托儿或AI套话刷评'
    },
    feedPromptInstructions: [
      '判断这条 B站首页/搜索/相关推荐视频卡片（结合标题、封面图，以及复判时给出的视频简介与标签）是不是推广广告、商业软广（恰饭/种草带货）或 AI 洗稿/标题党（全抓，尤其从严拦截产品推荐软广）。',
      '重点识别信号（命中任一条即高分）：',
      '1) 数码/电脑/手机/外设/家电/软件/AI工具的“推荐/选购指南/必买清单/闭眼入/实测真香/品牌横评种草”（例如苹果 Mac/MacBook/iPhone 推荐、各品牌笔记本/PC/显示器/耳机/键鼠推广种草）；',
      '2) 商业广告、官方/隐形恰饭植入、课程/App/游戏/大模型推广（特别是简介含购买链接/优惠码，或视频标签夹带与正文无关的品牌活动 tag 如“有事问千问”“阿里千问”“百亿补贴”）；',
      '3) AI 配音洗稿、AI 生成封面/大模型热点复读机、震惊体标题党与空洞盘点（如“XX到底有多离谱”“一定要看这篇”）。',
      '重要防误伤（以下属于非商业真实内容，请判低分）：',
      '1) 硬核编程/工程/拆解维修/纯踩坑吐槽/新闻事件评论/生活 vlog / 鬼畜搞笑 / 游戏实况且无明显产品推广导流意图；',
      '2) 严肃客观批评产品缺点、非带货纯开源或技术对比讨论。'
    ].join('\n'),
    feedPromptCategories: {
      human: '真实非推广创作：纯技术/生活/吐槽/娱乐视频，无产品推荐与商业带货意图',
      likely_ai: '疑似软广/标题党：强种草倾向的产品选购推荐、夸张测评噱头或轻度植入',
      ai_slop: '典型广告/软广恰饭/AI Slop：苹果或各品牌电脑数码推广、商单带货、活动标签恰饭或AI洗稿标题党'
    },
    formatContext(context) {
      if (!context) return '';
      if (typeof context === 'string') return `所属B站视频上下文:\n${context.slice(0, 1000)}`;
      const lines = [];
      if (context.title) lines.push(`视频标题: ${String(context.title).slice(0, 200)}`);
      if (context.desc) lines.push(`视频简介: ${String(context.desc).slice(0, 600)}`);
      if (Array.isArray(context.tags) && context.tags.length > 0) {
        lines.push(`视频标签: ${context.tags.slice(0, 12).join(' / ')}`);
      }
      return lines.length > 0 ? `所属B站视频上下文:\n${lines.join('\n')}` : '';
    },
    formatItem(item, tag) {
      const prefix = tag ? `[${tag}] ` : '';
      if (item.kind === 'feed') {
        const coverLabel = item.imageData
          ? '见下方附带封面图'
          : (item.hasMedia ? '有(未附图像)' : '无');
        const hasDetail = Boolean(item.desc || (Array.isArray(item.tags) && item.tags.length > 0));
        const headerTag = hasDetail ? '[B站视频卡片·含简介标签复判]' : '[B站视频卡片]';
        const meta = [`UP主: ${item.author || '(空)'}`, `数据: ${item.meta || '未知'}`, `封面: ${coverLabel}`];
        const lines = [
          `${prefix}${headerTag} ${meta.join(' | ')}`,
          `    标题: ${String(item.text || '(无标题)').slice(0, 300)}`
        ];
        if (item.tname) lines.push(`    分区: ${item.tname}`);
        if (Array.isArray(item.tags) && item.tags.length > 0) {
          lines.push(`    标签: ${item.tags.slice(0, 15).map(t => `#${t}`).join(' ')}`);
        }
        if (item.desc) {
          lines.push(`    视频简介: ${String(item.desc).slice(0, 900)}`);
        }
        return lines.join('\n');
      }
      const flags = [];
      if (item.isTop) flags.push('置顶');
      if (item.hasGoodsLink) flags.push('含商品/蓝链');
      const role = item.isReply ? '二级回复' : '一级评论';
      return (
        `${prefix}UP/用户: ${item.author || '(空)'} | 层级: ${role}${flags.length ? ` | 标记: ${flags.join(',')}` : ''}\n` +
        `    评论: ${String(item.text || '(无文字)').slice(0, 500)}`
      );
    }
  }
};

export function listChannels() {
  return Object.values(CHANNELS);
}

export function getChannel(channelId) {
  return CHANNELS[channelId] || null;
}

export function selectVisibleChannels(activeChannelId, showAll = false) {
  if (!showAll && activeChannelId && CHANNELS[activeChannelId]) {
    return [CHANNELS[activeChannelId]];
  }
  return listChannels();
}

export function detectChannelFromUrl(url) {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const ch of listChannels()) {
      if (ch.hosts.some(h => hostname === h || hostname.endsWith(`.${h}`))) {
        return ch.id;
      }
    }
  } catch (_) {}
  return null;
}

export function buildDefaultChannelSettings() {
  const out = {};
  for (const ch of listChannels()) {
    const entry = { enabled: Boolean(ch.defaultEnabled) };
    for (const opt of ch.options || []) {
      entry[opt.key] = Boolean(opt.default);
    }
    out[ch.id] = entry;
  }
  return out;
}
