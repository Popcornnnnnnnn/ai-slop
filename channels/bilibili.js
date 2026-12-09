/**
 * Bilibili (B站) channel adapter for SlopStamp.
 * Supports homepage, search, sidebar video cards, and Shadow DOM comments/replies.
 */
(() => {
  const observedRoots = new WeakSet();
  const observedScrollers = new WeakSet();
  let scheduleObserveRef = null;
  let windowScrollBound = false;

  function hashText(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function normalizeImageUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
    if (s.startsWith('//')) s = `https:${s}`;
    else if (s.startsWith('http://')) s = `https://${s.slice(7)}`;
    return /^https:\/\//i.test(s) ? s : '';
  }

  function extractBvidFromUrl(rawUrl) {
    const m = String(rawUrl || '').match(/\/video\/(BV[0-9A-Za-z]+)/);
    return m ? m[1] : '';
  }

  function parseBiliVideoDetailJson(json) {
    if (!json || typeof json !== 'object') {
      return { ok: false, reason: 'invalid_json' };
    }
    if (json.code === -412 || json.code === -352 || json.code === -403) {
      return { ok: false, blocked: true, reason: `bili_code_${json.code}` };
    }
    const view = json?.data?.View;
    if (json.code !== 0 || !view || typeof view !== 'object') {
      return { ok: false, reason: `bili_code_${json.code ?? 'unknown'}` };
    }
    const desc = String(view.desc || '').trim().slice(0, 900);
    const dynamic = String(view.dynamic || '').trim().slice(0, 300);
    const tname = String(view.tname || '').trim();
    const tags = Array.isArray(json.data.Tags)
      ? json.data.Tags.map(t => t?.tag_name).filter(Boolean).slice(0, 15)
      : [];
    if (!desc && tags.length === 0 && !tname) {
      return { ok: false, reason: 'empty_detail' };
    }
    return {
      ok: true,
      detail: {
        desc: dynamic && dynamic !== desc ? `${desc}\n动态: ${dynamic}`.trim() : desc,
        tname,
        tags
      }
    };
  }

  window.AiSlopBiliParser = { parseBiliVideoDetailJson };

  if (!window.AiSlopEngine?.registerChannel) return;

  const isOwnOverlayNode = node =>
    node?.nodeType === 1 &&
    node.classList &&
    (node.classList.contains('aislop-backdrop') ||
      node.classList.contains('aislop-pill') ||
      node.classList.contains('aislop-notice') ||
      node.classList.contains('aislop-meter') ||
      node.classList.contains('aislop-svg-defs') ||
      node.classList.contains('aislop-shadow-css'));

  function observeShadowRoot(sr, scheduleObserve) {
    if (!sr || observedRoots.has(sr)) return;
    observedRoots.add(sr);
    const mo = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (!isOwnOverlayNode(n)) {
            scheduleObserve();
            return;
          }
        }
        for (const n of m.removedNodes) {
          if (!isOwnOverlayNode(n)) {
            scheduleObserve();
            return;
          }
        }
      }
    });
    mo.observe(sr, { childList: true, subtree: true });
  }

  function isVideoCardEl(el) {
    return Boolean(el && el.matches('.bili-video-card, .video-page-card-small, .video-card'));
  }

  window.AiSlopEngine.registerChannel({
    channelId: 'bilibili',
    hostClass: 'aislop-ch-bilibili',
    selector: '.bili-video-card, .video-page-card-small, .video-card',

    getExtraClasses(_isAi, el) {
      return el && el.classList.contains('video-page-card-small') ? ['aislop-bili-compact'] : [];
    },

    queryElements() {
      const out = [];
      document.querySelectorAll('.bili-video-card, .video-page-card-small').forEach(el => {
        if (el.closest('.recommended-swipe-shim')) return;
        out.push(el);
      });

      const bewlySr = document.querySelector('#bewly')?.shadowRoot;
      if (bewlySr) {
        bewlySr.querySelectorAll('.video-card').forEach(card => {
          if (card.closest('.video-card-container--skeleton')) return;
          out.push(card);
        });
      }

      const bc = document.querySelector('bili-comments');
      const bcSr = bc?.shadowRoot;
      if (bcSr) {
        bcSr.querySelectorAll('bili-comment-thread-renderer').forEach(thread => {
          const tSr = thread.shadowRoot;
          if (!tSr) return;
          const commentBody = tSr.querySelector('bili-comment-renderer')?.shadowRoot?.querySelector('#body');
          if (commentBody) {
            commentBody.dataset.aislopBiliRole = 'comment';
            out.push(commentBody);
          }
          const repliesSr = tSr.querySelector('bili-comment-replies-renderer')?.shadowRoot;
          if (repliesSr) {
            repliesSr.querySelectorAll('bili-comment-reply-renderer').forEach(reply => {
              const rBody = reply.shadowRoot?.querySelector('#body');
              if (rBody) {
                rBody.dataset.aislopBiliRole = 'reply';
                out.push(rBody);
              }
            });
          }
        });
      }
      return out;
    },

    bindExtraListeners(scheduleObserve) {
      scheduleObserveRef = scheduleObserve;
      if (!windowScrollBound) {
        windowScrollBound = true;
        window.addEventListener('scroll', () => scheduleObserve(), { passive: true });
      }

      const bewlyHost = document.querySelector('#bewly');
      if (bewlyHost) {
        if (!bewlyHost.shadowRoot) {
          setTimeout(() => scheduleObserve(), 250);
        } else {
          const bewlySr = bewlyHost.shadowRoot;
          observeShadowRoot(bewlySr, scheduleObserve);
          bewlySr
            .querySelectorAll('main, .bewly-wrapper, [data-overlayscrollbars-viewport], .os-viewport')
            .forEach(scroller => {
              if (observedScrollers.has(scroller)) return;
              observedScrollers.add(scroller);
              scroller.addEventListener('scroll', () => scheduleObserve(), { passive: true });
            });
        }
      }

      const bcSr = document.querySelector('bili-comments')?.shadowRoot;
      if (bcSr) {
        observeShadowRoot(bcSr, scheduleObserve);
        bcSr.querySelectorAll('bili-comment-thread-renderer').forEach(thread => {
          const tSr = thread.shadowRoot;
          if (!tSr) return;
          observeShadowRoot(tSr, scheduleObserve);
          const rSr = tSr.querySelector('bili-comment-replies-renderer')?.shadowRoot;
          if (rSr) observeShadowRoot(rSr, scheduleObserve);
        });
      }
    },

    getPageContext() {
      const pathBvid = extractBvidFromUrl(location.pathname);
      if (!pathBvid) {
        return { title: document.title };
      }
      const titleEl = document.querySelector('h1.video-title, h1');
      const descEl = document.querySelector('.desc-info-text, #v_desc');
      const tags = Array.from(document.querySelectorAll('.tag-link, .video-tag-container a'))
        .map(a => (a.textContent || '').trim())
        .filter(Boolean)
        .slice(0, 12);
      return {
        bvid: pathBvid,
        title: (titleEl?.textContent || '').trim(),
        desc: (descEl?.textContent || '').trim().slice(0, 600),
        tags
      };
    },

    extractItem(el, _pageContext, channelCfg) {
      if (isVideoCardEl(el)) {
        if (channelCfg.scanFeed === false) return null;
        if (el.closest('.recommended-swipe-shim') || el.closest('.video-card-container--skeleton')) return null;

        const isBewly = el.classList.contains('video-card') && !el.classList.contains('bili-video-card');
        const isCompact = el.classList.contains('video-page-card-small');
        const titleEl = el.querySelector(
          isBewly
            ? 'h3[title], h3.video-card-title, h3.keep-two-lines, h3.keep-one-line, .video-card-info h3 a, .video-card-info h3'
            : (isCompact
              ? '.info .title, a.title, .title'
              : '.bili-video-card__info--tit a, .bili-video-card__info--tit')
        );
        const title = (titleEl?.getAttribute?.('title') || titleEl?.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (title.length < 2) return null;

        const authorEl = el.querySelector(
          isBewly
            ? '.video-card-meta__author, a[href*="space.bilibili.com"]'
            : (isCompact
              ? '.upname .name, .upname'
              : '.bili-video-card__info--author, .bili-video-card__info--owner')
        );
        const author = (authorEl?.textContent || '').replace(/\s+/g, ' ').trim();

        const chips = isBewly
          ? Array.from(el.querySelectorAll('.video-card-meta__chip'))
              .map(c => (c.textContent || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean)
          : [];
        const statsEl = el.querySelector(
          isBewly
            ? '.video-card-cover-stats__items, .video-card-meta-row'
            : (isCompact ? '.playinfo' : '.bili-video-card__stats')
        );
        const rawStatsText = (statsEl?.textContent || '').replace(/\s+/g, ' ').trim();
        const statsText = [rawStatsText, ...chips].filter(Boolean).join(' · ');

        const linkEls = Array.from(el.querySelectorAll('a[href]'));
        const adHrefEl = linkEls.find(a => /cm\.bilibili\.com/i.test(a.getAttribute('href') || a.href || ''));
        const bvHrefEl = linkEls.find(a => /\/video\/BV[0-9A-Za-z]+/.test(a.getAttribute('href') || a.href || ''));
        const primaryHref = adHrefEl?.href || bvHrefEl?.href || linkEls[0]?.href || '';

        const coverImg = el.querySelector(
          isBewly
            ? '.vertical-card-cover img, .horizontal-card-cover img, picture img, img[src*="hdslb.com"]'
            : (isCompact ? '.pic-box img, img' : '.bili-video-card__cover img, picture img, img')
        );
        const imageUrl = normalizeImageUrl(
          coverImg?.currentSrc || coverImg?.getAttribute?.('src') || coverImg?.getAttribute?.('data-src') || ''
        );
        if (coverImg && !imageUrl && !el.dataset.aislopWaitedImg) {
          el.dataset.aislopWaitedImg = '1';
          coverImg.addEventListener('load', () => scheduleObserveRef?.(), { once: true });
          setTimeout(() => scheduleObserveRef?.(), 500);
          return null;
        }

        const hasAdBadge = Boolean(
          el.querySelector(
            '.bili-video-card__info--ad, .bili-video-card__stats--ad, .bili-video-card__info--creative-ad, .ad-icon, [class*="--ad"]'
          )
        );
        const hasBewlyAdChip = chips.some(c => /^(广告|推广|创作推广)$/.test(c));
        const isOfficialAd =
          Boolean(adHrefEl) ||
          hasAdBadge ||
          hasBewlyAdChip ||
          /(^|\s)(广告|创作推广)(\s|$)/.test(statsText);

        if (!isOfficialAd && /live\.bilibili\.com/i.test(primaryHref)) {
          return null;
        }

        const bvid = extractBvidFromUrl(bvHrefEl?.href || primaryHref);
        const id = bvid ? `bili_v_${bvid}` : `bili_card_${hashText(`${author}|${title}|${primaryHref}`)}`;

        if (isOfficialAd) {
          return {
            id,
            kind: 'feed',
            bvid,
            text: title,
            author,
            meta: statsText || '广告',
            hasMedia: Boolean(imageUrl),
            imageUrl,
            localVerdict: {
              pct: 99,
              category: 'official_ad',
              provider: 'local-rule'
            }
          };
        }

        return {
          id,
          kind: 'feed',
          bvid,
          detailUrl: bvid ? `https://api.bilibili.com/x/web-interface/view/detail?bvid=${bvid}` : '',
          text: title,
          author,
          meta: statsText,
          hasMedia: Boolean(imageUrl),
          imageUrl
        };
      }

      const role = el.dataset.aislopBiliRole;
      if (!role) return null;
      if (channelCfg.scanComments === false) return null;

      const sr = el.getRootNode();
      if (!(sr instanceof ShadowRoot)) return null;

      const richTextEl = sr.querySelector('bili-rich-text');
      const richSr = richTextEl?.shadowRoot;
      const contentsEl = richSr?.querySelector('#contents');
      const rawText = contentsEl?.textContent || richTextEl?.textContent || '';
      const text = rawText.replace(/\s+/g, ' ').trim();

      const hasGoodsLink = Boolean(
        richSr?.querySelector(
          'a[data-type="goods"], a[data-goods-key], a[href*="cm.bilibili.com"], a[href*="b23.tv/cm-"]'
        )
      );
      if (text.length < 2 && !hasGoodsLink) return null;

      const userInfoSr = sr.querySelector('bili-comment-user-info')?.shadowRoot;
      const userLink = userInfoSr?.querySelector('#user-name a, #user-name');
      const author = (userLink?.textContent || '').replace(/\s+/g, ' ').trim();
      const userHref = userLink?.getAttribute?.('href') || '';
      const isTop = Boolean(sr.querySelector('#top'));
      const isReply = role === 'reply';

      const pathBvid = extractBvidFromUrl(location.pathname) || 'page';
      const id = `bili_c_${hashText(`${pathBvid}|${role}|${userHref || author}|${text.slice(0, 120)}`)}`;

      if (hasGoodsLink) {
        return {
          id,
          kind: 'comment',
          isReply,
          isTop,
          hasGoodsLink: true,
          author,
          text,
          localVerdict: {
            pct: 99,
            category: 'goods_ad',
            provider: 'local-rule'
          }
        };
      }

      return {
        id,
        kind: 'comment',
        isReply,
        isTop,
        hasGoodsLink: false,
        author,
        text
      };
    },

    async fetchItemDetail(item) {
      const bvid = String(item?.bvid || '');
      if (!/^BV[0-9A-Za-z]+$/.test(bvid)) {
        return { ok: false, reason: 'invalid_bvid' };
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(
          `https://api.bilibili.com/x/web-interface/view/detail?bvid=${encodeURIComponent(bvid)}`,
          { credentials: 'omit', signal: controller.signal }
        );
        if (res.status === 412 || res.status === 429 || res.status === 403 || !res.ok) {
          return {
            ok: false,
            blocked: res.status === 412 || res.status === 429 || res.status === 403,
            reason: `http_${res.status}`
          };
        }
        const json = await res.json();
        return parseBiliVideoDetailJson(json);
      } catch (err) {
        return { ok: false, reason: String(err?.message || err || 'fetch_error') };
      } finally {
        clearTimeout(timer);
      }
    }
  });
})();
