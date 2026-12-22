/**
 * X (Twitter) channel adapter for AI-SLOP.
 */
(() => {
  function isDiscoverMoreArticle(article) {
    let cur = article.previousElementSibling;
    let steps = 0;
    while (cur && steps < 12) {
      const txt = (cur.innerText || '').trim();
      if (/^(Discover more|发现更多|More posts|更多帖子)$/i.test(txt)) {
        return true;
      }
      if (cur.matches('article[data-testid="tweet"]')) {
        return cur.dataset.aislopDiscover === '1';
      }
      cur = cur.previousElementSibling;
      steps++;
    }
    return false;
  }

  function extractMainTweetText(article) {
    const nodes = Array.from(article.querySelectorAll('[data-testid="tweetText"]'));
    for (const n of nodes) {
      const quoteBox = n.closest('div[role="link"][tabindex="0"]');
      if (!quoteBox || !article.contains(quoteBox)) {
        return (n.innerText || '').trim();
      }
    }
    return nodes[0] ? (nodes[0].innerText || '').trim() : '';
  }

  function extractArticleBase(article) {
    const timeEl =
      article.querySelector('[data-testid="User-Name"] time[datetime]') ||
      article.querySelector('a[href*="/status/"] > time[datetime]');
    if (!timeEl) return null;

    const statusLink = timeEl.closest('a[href*="/status/"]');
    const href = statusLink ? statusLink.getAttribute('href') || '' : '';
    const match = href.match(/^\/([^/]+)\/status\/(\d+)/i);
    if (!match) return null;

    const handle = match[1];
    const id = match[2];
    const userBox = article.querySelector('[data-testid="User-Name"]');
    let displayName = '';
    if (userBox) {
      const firstLink = userBox.querySelector('a[href^="/"]');
      displayName = firstLink ? (firstLink.innerText || '').trim().split('\n')[0] : '';
    }
    const blueVerified = Boolean(userBox && userBox.querySelector('[data-testid="icon-verified"]'));
    const text = extractMainTweetText(article);
    const hasMedia = Boolean(
      article.querySelector(
        '[data-testid="tweetPhoto"], video, [data-testid="videoPlayer"], [data-testid="card.wrapper"]'
      )
    );
    return { id, handle, displayName, blueVerified, text, hasMedia };
  }

  function extractTweetImageUrl(article) {
    const selectors = [
      '[data-testid="tweetPhoto"] img',
      '[data-testid="card.layoutLarge.media"] img',
      '[data-testid="card.layoutSmall.media"] img',
      '[data-testid="videoPlayer"] video[poster]'
    ];
    for (const sel of selectors) {
      for (const node of article.querySelectorAll(sel)) {
        const raw = node.tagName === 'VIDEO'
          ? node.getAttribute('poster')
          : (node.currentSrc || node.getAttribute('src'));
        const url = String(raw || '').trim();
        if (!/^https:\/\//i.test(url)) continue;
        if (/\/emoji\/|\/profile_images\//i.test(url)) continue;
        return url;
      }
    }
    return '';
  }

  function isPromotedTweet(article) {
    if (!article) return false;
    // X wraps every video in placementTracking, so only the visible label counts.
    for (const span of article.querySelectorAll('span')) {
      const t = (span.innerText || span.textContent || '').trim();
      if (/^(Ad|Promoted|广告|推广)$/.test(t) && !span.closest('[data-testid="tweetText"], [data-testid="User-Name"]')) {
        return true;
      }
    }
    return false;
  }

  window.AiSlopEngine.registerChannel({
    channelId: 'x',
    hostClass: 'aislop-ch-x',
    selector: 'article[data-testid="tweet"]',
    textFirstFeed: true,

    getPageContext() {
      const m = location.pathname.match(/^\/([^/]+)\/status\/(\d+)/i);
      if (!m) {
        return { mode: 'feed', opHandle: '', statusId: '', postText: '' };
      }
      const opHandle = m[1].toLowerCase();
      const statusId = m[2];
      let postText = '';
      for (const art of document.querySelectorAll('article[data-testid="tweet"]')) {
        const info = extractArticleBase(art);
        if (info && info.id === statusId) {
          postText = info.text || '';
          break;
        }
      }
      return { mode: 'status', opHandle, statusId, postText };
    },

    extractItem(article, pageContext, channelCfg) {
      if (pageContext.mode === 'status' && channelCfg.scanReplies === false) return null;
      if (pageContext.mode === 'feed' && channelCfg.scanFeed === false) return null;

      if (isDiscoverMoreArticle(article)) {
        article.dataset.aislopDiscover = '1';
        return null;
      }

      const info = extractArticleBase(article);
      if (!info) return null;

      if (pageContext.mode === 'status') {
        if (info.id === pageContext.statusId) return null;
        if (info.handle.toLowerCase() === pageContext.opHandle) return null;
      }

      const kind = pageContext.mode === 'feed' ? 'feed' : 'comment';
      const imageUrl = kind === 'feed' ? extractTweetImageUrl(article) : '';
      if (kind === 'feed') {
        if ((!info.text || info.text.trim().length < 2) && !imageUrl) return null;
      } else if (!info.text || info.text.trim().length < 2) {
        return null;
      }
      if (kind === 'feed' && isPromotedTweet(article)) {
        return {
          ...info,
          kind,
          imageUrl,
          localVerdict: {
            pct: 99,
            category: 'official_ad',
            provider: 'local-rule'
          }
        };
      }
      return { ...info, kind, imageUrl };
    }
  });
})();
