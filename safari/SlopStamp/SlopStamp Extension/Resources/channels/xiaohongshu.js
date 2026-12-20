/**
 * Xiaohongshu (小红书) channel adapter for AI-SLOP.
 */
(() => {
  const boundScrollers = new WeakSet();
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

  function isNoteModalOpen() {
    const nodes = document.querySelectorAll('.note-detail-mask, #noteContainer');
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return true;
    }
    return false;
  }

  function normalizeImageUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
    if (s.startsWith('//')) s = `https:${s}`;
    else if (s.startsWith('http://')) s = `https://${s.slice(7)}`;
    return /^https:\/\//i.test(s) ? s : '';
  }

  function isFeedCardEl(el) {
    return Boolean(el && el.matches('section.note-item, div.note-item'));
  }

  function parseXhsNoteDetailHtml(html, noteId = '') {
    const textHtml = String(html || '');
    if (!textHtml) return { ok: false, reason: 'empty_html' };

    const marker = 'window.__INITIAL_STATE__=';
    const idx = textHtml.indexOf(marker);
    let rawMap = null;
    let noteDetailMissing = true;

    if (idx !== -1) {
      const after = textHtml.slice(idx + marker.length);
      const endIdx = after.indexOf('</script>');
      const raw = endIdx !== -1 ? after.slice(0, endIdx) : '';
      const nIdx = raw.indexOf('"noteDetailMap":');
      if (nIdx !== -1) {
        noteDetailMissing = false;
        const braceStart = raw.indexOf('{', nIdx);
        if (braceStart !== -1) {
          let depth = 0;
          let inStr = false;
          let esc = false;
          let braceEnd = -1;
          for (let i = braceStart; i < raw.length; i++) {
            const ch = raw[i];
            if (inStr) {
              if (esc) esc = false;
              else if (ch === '\\') esc = true;
              else if (ch === '"') inStr = false;
            } else if (ch === '"') {
              inStr = true;
            } else if (ch === '{') {
              depth++;
            } else if (ch === '}') {
              depth--;
              if (depth === 0) {
                braceEnd = i;
                break;
              }
            }
          }
          if (braceEnd !== -1) {
            const sanitized = raw
              .slice(braceStart, braceEnd + 1)
              .replace(/:\s*undefined\b/g, ':null')
              .replace(/\[\s*undefined\b/g, '[null')
              .replace(/,\s*undefined\b/g, ',null');
            try {
              rawMap = JSON.parse(sanitized);
            } catch (_) {}
          }
        }
      }
    }

    if (noteDetailMissing && /captcha|安全验证|访问异常|请先登录|website-login/i.test(textHtml)) {
      return { ok: false, blocked: true, reason: 'verify_or_login' };
    }

    if (rawMap && typeof rawMap === 'object') {
      const entry = (noteId && rawMap[noteId]) || Object.values(rawMap)[0];
      const n = entry?.note || entry;
      if (n && typeof n === 'object') {
        const detailText = String(n.desc || '').trim().slice(0, 1400);
        const tags = Array.isArray(n.tagList)
          ? n.tagList.map(t => t?.name).filter(Boolean).slice(0, 12)
          : [];
        const imageCount = Array.isArray(n.imageList) ? n.imageList.length : 0;
        if (detailText || tags.length > 0) {
          return {
            ok: true,
            detail: {
              detailText,
              tags,
              noteType: String(n.type || ''),
              imageCount,
              ipLocation: String(n.ipLocation || ''),
              commentCount: String(n.interactInfo?.commentCount || ''),
              collectCount: String(n.interactInfo?.collectedCount || '')
            }
          };
        }
      }
    }

    if (typeof DOMParser === 'function') {
      try {
        const doc = new DOMParser().parseFromString(textHtml, 'text/html');
        const domDesc = doc.querySelector('#detail-desc')?.textContent?.trim() || '';
        const metaDesc = doc.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '';
        const fallbackText = (domDesc || metaDesc).slice(0, 1400);
        if (fallbackText) {
          return {
            ok: true,
            detail: {
              detailText: fallbackText,
              tags: [],
              noteType: '',
              imageCount: 0,
              ipLocation: '',
              commentCount: '',
              collectCount: ''
            }
          };
        }
      } catch (_) {}
    }

    return { ok: false, reason: 'empty_detail' };
  }

  window.AiSlopXhsParser = { parseXhsNoteDetailHtml };

  window.AiSlopEngine.registerChannel({
    channelId: 'xiaohongshu',
    hostClass: 'aislop-ch-xiaohongshu',
    selector: 'div.comment-item, section.note-item, div.note-item',

    getExtraClasses(isAi, el) {
      return !isAi && el && !isFeedCardEl(el) ? ['aislop-xhs-compact'] : [];
    },

    bindExtraListeners(scheduleObserve) {
      scheduleObserveRef = scheduleObserve;
      if (!windowScrollBound) {
        windowScrollBound = true;
        window.addEventListener('scroll', () => scheduleObserve(), { passive: true });
      }
      document.querySelectorAll('.note-scroller').forEach(scroller => {
        if (boundScrollers.has(scroller)) return;
        boundScrollers.add(scroller);
        scroller.addEventListener('scroll', () => scheduleObserve(), { passive: true });
      });
    },

    isNearVisible(el) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
      const scroller = el.closest('.note-scroller');
      if (scroller) {
        const sRect = scroller.getBoundingClientRect();
        return rect.bottom >= sRect.top - 120 && rect.top <= sRect.bottom + 220;
      }
      return rect.bottom >= -120 && rect.top <= window.innerHeight + 220;
    },

    getPageContext() {
      const titleEl = document.querySelector('#detail-title, .note-content .title');
      const descEl = document.querySelector('#detail-desc, .note-content .desc');
      const authorEl = document.querySelector('.author-wrapper .username, .note-container .author .name');
      return {
        noteTitle: titleEl ? (titleEl.innerText || '').trim() : '',
        noteDesc: descEl ? (descEl.innerText || '').trim() : '',
        noteAuthor: authorEl ? (authorEl.innerText || '').trim() : ''
      };
    },

    extractItem(el, pageContext, channelCfg) {
      if (isFeedCardEl(el)) {
        if (channelCfg.scanFeed === false || isNoteModalOpen()) return null;

        const coverImg = el.querySelector('a.cover img, .cover img');
        const imageUrl = normalizeImageUrl(
          coverImg?.currentSrc || coverImg?.getAttribute('src') || coverImg?.getAttribute('data-src') || ''
        );
        if (coverImg && !imageUrl && !el.dataset.aislopWaitedImg) {
          el.dataset.aislopWaitedImg = '1';
          coverImg.addEventListener('load', () => scheduleObserveRef?.(), { once: true });
          setTimeout(() => scheduleObserveRef?.(), 650);
          return null;
        }

        const titleEl = el.querySelector('a.title span, .footer .title, a.title, .title');
        const title = titleEl ? (titleEl.innerText || '').trim() : '';
        const authorEl = el.querySelector('.author-wrapper .name, .author .name, span.name, .username');
        const authorName = authorEl ? (authorEl.innerText || '').trim() : '';
        const likesEl = el.querySelector('.like-wrapper .count, .count');
        const likes = likesEl ? (likesEl.innerText || '').trim() : '';
        const linkEl = el.querySelector('a.cover, a[href*="/explore/"], a[href*="/discovery/item/"]');
        const href = linkEl ? linkEl.getAttribute('href') || '' : '';

        if (title.length < 2 && !imageUrl) return null;

        const idMatch = href.match(/\/(?:explore|discovery\/item)\/([0-9a-zA-Z]+)/);
        const noteId =
          el.dataset.noteId ||
          (idMatch ? idMatch[1] : '') ||
          hashText(`${authorName}|${title}|${imageUrl}`);
        const detailUrl = /^\/(?:explore|discovery\/item)\//i.test(href) ? href : '';
        const hasAdDom = Boolean(
          el.querySelector('.ad-tag, [class*="ad-badge"], [class*="sponsor"], [data-ad="true"]')
        );
        const hasAdText = Array.from(el.querySelectorAll('span, div')).some(node => {
          if (node.children.length > 0) return false;
          const t = (node.innerText || node.textContent || '').trim();
          return /^(广告|赞助|薯条推广|品牌合作)$/.test(t);
        });
        const baseFeed = {
          id: `xhs_feed_${noteId}`,
          noteId,
          kind: 'feed',
          authorName,
          likes,
          text: title,
          hasMedia: Boolean(imageUrl),
          imageUrl,
          detailUrl
        };
        if (hasAdDom || hasAdText) {
          baseFeed.localVerdict = {
            pct: 99,
            category: 'official_ad',
            provider: 'local-rule'
          };
        }
        return baseFeed;
      }

      const authorEl = el.querySelector('.author a.name, .author .name');
      const authorName = authorEl ? (authorEl.innerText || '').trim() : '';
      const authorTag = el.querySelector('.author .tag');
      const isAuthorTag = Boolean(authorTag && /作者/.test(authorTag.innerText || ''));
      const isSelfReply = isAuthorTag || (Boolean(pageContext.noteAuthor) && authorName === pageContext.noteAuthor);
      if (isSelfReply) return null;

      const isSubComment = el.classList.contains('comment-item-sub');
      if (!isSubComment && channelCfg.scanParentComments === false) return null;
      if (isSubComment && channelCfg.scanSubComments === false) return null;

      const textEl = el.querySelector('.content .note-text, .content');
      const text = textEl ? (textEl.innerText || '').trim() : '';
      if (!text || text.trim().length < 2) return null;

      const locationEl = el.querySelector('.info .date .location, .date .location');
      const locationText = locationEl ? (locationEl.innerText || '').trim() : '';
      const hasMedia = Boolean(
        el.querySelector('.comment-picture, .pictures, .content img:not(.note-text-emoji)')
      );

      const rawId = el.id ? el.id.replace(/^comment-/, '') : '';
      const id = rawId || `xhs_${hashText(`${authorName}|${text}`)}`;

      const isLocalSpamComment =
        /(?:加[vV微]|vx[:：]?\s*[a-zA-Z0-9_-]{5,}|私信领|主页看.{0,6}资料|点击头像.{0,6}领|扣\s*1\s*(?:发你|领|安排)|有偿代|免费领教程)/.test(
          text
        );
      const commentItem = {
        id,
        kind: 'comment',
        authorName,
        isSubComment,
        location: locationText,
        text,
        hasMedia
      };
      if (isLocalSpamComment) {
        commentItem.localVerdict = {
          pct: 95,
          category: 'spam',
          provider: 'local-rule'
        };
      }
      return commentItem;
    },

    async fetchItemDetail(item) {
      const url = String(item?.detailUrl || '');
      if (!/^\/(?:explore|discovery\/item)\//i.test(url)) {
        return { ok: false, reason: 'invalid_detail_url' };
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(url, { credentials: 'include', signal: controller.signal });
        const redirectedToBlock =
          res.redirected && /login|captcha|verify|website-login/i.test(res.url || '');
        if (!res.ok || redirectedToBlock) {
          return { ok: false, blocked: true, reason: `http_${res.status}` };
        }
        const html = await res.text();
        return parseXhsNoteDetailHtml(html, item.noteId || '');
      } catch (err) {
        return { ok: false, reason: String(err?.message || err || 'fetch_error') };
      } finally {
        clearTimeout(timer);
      }
    }
  });
})();
