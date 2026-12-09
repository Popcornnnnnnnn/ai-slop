/**
 * Single source of truth for all supported platform channels.
 * To add a new channel later:
 *   1. Add an entry to CHANNELS below
 *   2. Add channels/<id>.js adapter calling window.AiSlopEngine.registerChannel(...)
 *   3. Add its content_scripts entry in manifest.json
 */

export const COMMENT_REASON_CRITERIA = Object.freeze({
  clean: '有信息量、具体经验或真实互动（含高信息量AI辅助回复）',
  fluff: '水评：零信息量复述原帖、大模型总结废话或泛赞套话',
  shill: '托儿：水军演戏吹捧、自问自答种草',
  spam: '引流：带货蓝链、私域导流、互关或硬广刷屏'
});

export const FEED_REASON_CRITERIA = Object.freeze({
  clean: '高诚意原创、正常日常分享或高质量AI作品',
  ad: '软广：商业推广、恰饭带货或隐形种草导流',
  clickbait: '标题党：震惊噱头、焦虑营销或诱导扣1转发',
  slop_gen: '洗稿：低质AI批量生成、塑料大字报或搬运拼凑'
});

export const CHANNELS = {
  x: {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X',
    hosts: ['x.com', 'twitter.com'],
    defaultEnabled: true,
    feedImageStrategy: 'text_first',
    options: [
      { key: 'scanReplies', label: '自动扫描帖子评论区（推荐）', default: true },
      { key: 'scanFeed', label: '扫描首页/个人页信息流（文本先行）', default: true },
      { key: 'deepCheckGrayZone', label: '灰区帖子（30%–70%）自动拉配图复判', default: true }
    ],
    promptInstructions: [
      '评估这条 X (Twitter) 回复的 SLOP 程度（判“是否零信息垃圾/水军/引流”，而不是简单判“是真人还是AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 零信息量水评（fluff）：脱离具体细节复述原帖、工整转折安全废话（如“确实…不过也要看…”）、英文 reply-guy 套话（"Great point! This highlights..."）或末尾硬配无关装饰 emoji 的大模型腔；',
      '2) 水军托儿（shill）：毫无依据的演戏捧场或矩阵互暖；',
      '3) 引流硬广（spam）：千篇一律点赞互关模板或评论区带货/导流。',
      '明确豁免判低分（clean，哪怕由 AI 辅助润色整理也放行）：',
      '1) 给出具体报错排查、代码、实测参数、价格对比或信息增量的高质量回答（即使带一点AI条理格式也判低分）；',
      '2) 直球提问、吐槽、反驳质疑、口语俚语、@grok / @bot 工具指令及玩梗短评。'
    ].join('\n'),
    promptCategories: COMMENT_REASON_CRITERIA,
    feedPromptInstructions: [
      '评估这条 X (Twitter) 信息流帖子的 SLOP 程度（判“是否低诚意垃圾/软广/标题党”，而不是“是否用了AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 低质 AI 批量洗稿（slop_gen）：塑料磨皮 AI 生图配空洞心灵鸡汤/热点拼凑、模板化批量起号；',
      '2) 标题党与诱导互动（clickbait）：制造焦虑或暴富噱头、“99%的人不知道”“评论区扣1/转发+关注领Prompt/PDF”；',
      '3) 软广导流（ad）：隐形赞助、卖课、AI工具/币圈水文吹捧与私域导流账号（哪怕真人出镜也判高分）。',
      '明确豁免判低分（clean，高质量 AI 创作照样放行）：',
      '1) 高投入高价值 AI 作品、硬核开源项目/产品一手实测、严谨技术解析与真实新闻；',
      '2) 真实生活随手拍、未精修截图、直球吐槽、搞笑玩梗且无营销导流意图。'
    ].join('\n'),
    feedPromptCategories: FEED_REASON_CRITERIA,
    formatContext(context) {
      const postText = typeof context === 'string' ? context : context?.postText;
      return postText ? `所属原帖上下文:\n${String(postText).slice(0, 1000)}` : '';
    },
    formatItem(item, tag) {
      const prefix = tag ? `[${tag}] ` : '';
      if (item.kind === 'feed') {
        const mediaLabel = item.imageData
          ? '见下方附带配图'
          : (item.hasMedia ? '文本初筛(灰区补图)' : '无');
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
    feedImageStrategy: 'cover_first',
    options: [
      { key: 'scanParentComments', label: '自动扫描笔记一级评论', default: true },
      { key: 'scanSubComments', label: '也扫描展开的二级子回复（抓水军托儿）', default: true },
      { key: 'scanFeed', label: '扫描首页/搜索外层帖子卡片（图文多模态）', default: true },
      { key: 'deepCheckGrayZone', label: '灰区卡片（30%–70%）慢速拉正文复判', default: true }
    ],
    promptInstructions: [
      '评估这条小红书评论的 SLOP 程度（判“是否零信息废话/水军托儿/引流”，而不是简单判“真人还是AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 零信息水评（fluff）：脱离细节的 AI 总结腔或套话（如“说得太透彻了，确实…不过也要结合自身情况…”“看完深有感触…”）；',
      '2) 水军托儿（shill）：自问自答演戏种草（如“姐妹我也刚入同款没踩雷”“蹲个店铺/求链接”且毫无具体型号或体验细节）；',
      '3) 引流模板（spam）：机械点赞互暖或“看主页/私信发你/滴滴/平替找我”。',
      '明确豁免判低分（clean，高信息量 AI 整理也放行）：',
      '1) 有真实价格、地区、型号、避坑/实操细节的长回复（即使用 AI 辅助排版也判低分）；',
      '2) 原生口语短评/玩梗（“蹲”“码住”“笑死”“避雷了”）、质疑反驳、纯表情包或简短情绪感叹。'
    ].join('\n'),
    promptCategories: COMMENT_REASON_CRITERIA,
    feedPromptInstructions: [
      '评估这条小红书外层笔记卡片（结合标题与封面图）的 SLOP 程度（判“是否工业垃圾/软广/标题党”，而不是“是否用了AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 低质 AI 洗稿封面（slop_gen）：塑料感 AI 网红脸/批产大字报/模板化清单搬运；',
      '2) 夸张标题党（clickbait）：焦虑恐吓或暴富噱头（如“后悔没早知道”“月入过万”“全网最全保姆级/封神”“别再xx了”）配商业海报感封面；',
      '3) 软广种草（ad）：隐形品牌推广、课程/副业/医美引流、“按头安利/平替神仙好物/扣1看主页”（哪怕真人实拍只要是商业软广也判高分）。',
      '明确豁免判低分（clean，高质量 AI 创作照样放行）：',
      '1) 高水准 AI 视觉作品、真诚教程干货、客观实测/避坑对比（若复判“完整正文”细节真实具体请降为低分）；',
      '2) 真实日常生活随手拍、未精修风景/美食/宠物/穿搭实拍与真诚个人求助吐槽。'
    ].join('\n'),
    feedPromptCategories: FEED_REASON_CRITERIA,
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
    feedImageStrategy: 'text_first',
    options: [
      { key: 'scanFeed', label: '扫描首页/搜索/推荐视频卡片（文本先行抓软广）', default: true },
      { key: 'scanComments', label: '扫描视频评论区（置顶蓝链/托儿/水评）', default: true },
      { key: 'deepCheckGrayZone', label: '灰区视频（30%–70%）自动补封面与简介标签复判', default: true }
    ],
    promptInstructions: [
      '评估这条 B站 (Bilibili) 视频评论的 SLOP 程度（判“是否商单引流/托儿/零信息水评”，而不是简单判“真人还是AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 带货引流（spam）：评论区置顶/非置顶蓝链、短链跳转（b23.tv / 领券 / 下单 / 置顶链接 / 抽奖引流）；',
      '2) 水军托儿（shill）：假装真实用户吹捧评测里的电脑/数码/品牌/软件（如“正好想买这台电脑闭眼冲了”“用了半年真香求链接”“感谢UP主推荐已下单”）且无真实缺点对比；',
      '3) 零信息水评（fluff）：脱离视频具体内容的 AI 三段式总结废话或无关刷屏互粉。',
      '明确豁免判低分（clean，高信息量 AI 整理也放行）：',
      '1) 吐槽UP主恰饭/广告（“防不胜防”“又恰了多少”）、空降坐标、玩梗、[笑哭][doge]等弹幕体吐槽；',
      '2) 具体硬件配置/使用优缺点实测、报错求助或技术细节总结（即使由 AI 辅助归纳也判低分）。'
    ].join('\n'),
    promptCategories: COMMENT_REASON_CRITERIA,
    feedPromptInstructions: [
      '评估这条 B站视频卡片（结合标题，以及复判时提供的封面图、视频简介与标签）的 SLOP 程度（判“是否恰饭软广/低质洗稿/标题党”，而不是“是否使用 AI”）。',
      '重点判高分信号（SLOP）：',
      '1) 商业软广与产品种草（ad）：数码/电脑/手机/外设/家电/软件/AI工具的“推荐/选购指南/必买清单/闭眼入/实测真香”（例如苹果 Mac/MacBook/iPhone 推荐、各品牌笔记本/PC/显示器/耳机推广），或简介含带货购买链接/优惠码、标签夹带无关品牌活动 tag（如“有事问千问”“阿里千问”“百亿补贴”）；',
      '2) 低质 AI 洗稿（slop_gen）：AI 配音念通稿、批量搬运热点复读机、无实质信息的拼凑盘点；',
      '3) 震惊标题党（clickbait）：“XX到底有多离谱”“99%人不知道”“看完不买后悔”等纯噱头标题。',
      '明确豁免判低分（clean，高质量 AI 创作照样放行）：',
      '1) 高诚意 AI 动画/短片/音乐创作、硬核开源 AI 工具或编程工程/拆解维修实战（无商业软广推销意图）；',
      '2) 真实生活 vlog、鬼畜搞笑、游戏实况、严肃新闻评述或客观挑刺产品缺点的非带货内容。'
    ].join('\n'),
    feedPromptCategories: FEED_REASON_CRITERIA,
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
          : (item.hasMedia ? '文本初筛(灰区补图)' : '无');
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
