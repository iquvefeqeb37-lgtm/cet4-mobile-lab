/* ==========================================================================
   学黑盒 · 1:1 小黑盒学习社区界面与竖向进度条交互引擎 (v6_heybox_clone.js)
   覆盖能力：
   1. 离线 KaTeX auto-render（unicodeTextInMathMode: 'ignore' 零警告，动态评论也自动渲染）
   2. 顶栏社区频道切换 Toast + 轻量发布笔记浮层（发布即上墙并持久化）
   3. 帖子次级粘性条（< 返回、滚动渐显小作者栏、关注双向同步、一键复制链接）
   4. 右侧悬浮竖向大板块阅读进度条（百分比 + 竖轨实时填满 + 5 节点追踪 + 窄屏抽屉）
   5. 评论区全量交互（主评/楼中楼回复、每条评论点赞、帖子点赞/收藏/关注 localStorage 持久化）
   6. 84vw 居中毛玻璃原卷核对弹层（Tab 切换 + 点击原尺寸缩放 + 键盘 ←/→/Esc）
   ========================================================================== */

(function () {
  'use strict';

  /* ---------- 1. 基础工具与安全存储 ---------- */
  var POST_ID = (document.body && document.body.getAttribute('data-post-id')) || 'life-diet-dopamine-v2';
  var POST_LABEL = (document.body && document.body.getAttribute('data-post-label')) || '饮食自救 × 多巴胺 × 英语反推';
  var STORAGE_KEY = 'xh_v6_state_' + POST_ID;

  var DEFAULT_REFS = {};
  var REF_MAP = Object.assign({}, DEFAULT_REFS, window.PAGE_REF_MAP || {});

  var THUMB_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 6.59 7.59C6.22 7.95 6 8.45 6 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/>' +
    '</svg>';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadState() {
    var fallback = {
      followed: null,
      postLiked: false,
      postFaved: null,
      commentLikes: {},
      userComments: [],
      userReplies: {}
    };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        followed: typeof parsed.followed === 'boolean' ? parsed.followed : null,
        postLiked: Boolean(parsed.postLiked),
        postFaved: typeof parsed.postFaved === 'boolean' ? parsed.postFaved : null,
        commentLikes: parsed.commentLikes && typeof parsed.commentLikes === 'object' ? parsed.commentLikes : {},
        userComments: Array.isArray(parsed.userComments) ? parsed.userComments : [],
        userReplies: parsed.userReplies && typeof parsed.userReplies === 'object' ? parsed.userReplies : {}
      };
    } catch (_) {
      return fallback;
    }
  }

  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      /* 静默降级：无痕或受限 file:// 环境下不阻塞交互 */
    }
  }

  function formatNow() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return m + '-' + day + ' ' + hh + ':' + mm;
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (_) {
      /* 忽略极端剪贴板限制 */
    }
  }

  /* ---------- 2. 极轻 Toast 提示 ---------- */
  var toastTimer = null;
  function showToast(msg, duration) {
    var el = document.getElementById('xh-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'xh-toast';
      el.className = 'xh-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
    }, duration || 2200);
  }

  /* ---------- 3. 离线 KaTeX auto-render（零 unicodeTextInMathMode 警告） ---------- */
  function renderMathIn(target) {
    if (typeof window.renderMathInElement !== 'function' || !target) return;
    try {
      window.renderMathInElement(target, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'input', 'option'],
        throwOnError: false,
        strict: function (code) {
          return code === 'unicodeTextInMathMode' ? 'ignore' : 'warn';
        }
      });
    } catch (_) {
      /* 单处公式异常不中断整页交互 */
    }
  }

  function initMath() {
    var targets = document.querySelectorAll('.xh-article, .xh-toc-inline, .xh-comments-list');
    if (targets.length) {
      targets.forEach(function (el) { renderMathIn(el); });
    } else {
      renderMathIn(document.body);
    }
  }

  /* ---------- 4. 顶栏导航 + 次级粘性条 + 作者关注联动 ---------- */
  function initNavAndSubbar(state, openNoteModal, openRoadmapModal) {
    // 频道点击：支持 84vw 学习路线弹层、真实相对页面跳转（http/file 双协议）及旧版 # 占位提示
    document.querySelectorAll('.xh-nav-link').forEach(function (link) {
      link.addEventListener('click', function (e) {
        if (link.getAttribute('data-action') === 'open-roadmap') {
          e.preventDefault();
          if (typeof openRoadmapModal === 'function') openRoadmapModal(link);
          return;
        }
        if (link.classList.contains('is-active')) {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        var href = (link.getAttribute('href') || '').trim();
        var isRealPageLink = Boolean(href && href !== '#' && href.indexOf('javascript:') !== 0);
        if (isRealPageLink) {
          return; // 放行真实章节页面跳转（兼容 http://127.0.0.1 与 file:///）
        }
        e.preventDefault();
        var custom = link.getAttribute('data-toast');
        showToast(custom || ('当前正在阅读「' + POST_LABEL + '」帖子，其他科目板块可后续扩充'), 2600);
      });
    });

    // 其他显式挂 data-action="open-roadmap" 的按钮或链接
    document.querySelectorAll('[data-action="open-roadmap"]').forEach(function (el) {
      if (el.classList.contains('xh-nav-link')) return;
      el.addEventListener('click', function (e) {
        e.preventDefault();
        if (typeof openRoadmapModal === 'function') openRoadmapModal(el);
      });
    });

    // 品牌 Logo：若为站内锚点则回顶，若为真实相对页链接则放行跳转
    var brand = document.querySelector('.xh-brand');
    if (brand) {
      brand.addEventListener('click', function (e) {
        var href = (brand.getAttribute('href') || '').trim();
        if (!href || href === '#' || href === '#top') {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    }

    // 个人学习头像提示
    var userTrigger = document.querySelector('.xh-user-trigger');
    if (userTrigger) {
      userTrigger.addEventListener('click', function () {
        showToast('当前学习账号：学友 Lv.20 · 点赞、收藏与笔记均自动缓存在本机');
      });
    }

    // 「发布笔记」深黑实心按钮
    document.querySelectorAll('.xh-publish-btn, [data-action="publish-note"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (typeof openNoteModal === 'function') {
          openNoteModal(btn);
        }
      });
    });

    // 次级条 < 返回
    var backBtn = document.querySelector('.xh-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if ((window.scrollY || document.documentElement.scrollTop || 0) > 120) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          showToast('已回到帖首 · ' + POST_LABEL);
        } else {
          showToast('当前位于「' + POST_LABEL + '」帖子顶部');
        }
      });
    }

    // 次级条右侧分享图标
    var shareBtn = document.querySelector('.xh-share-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', function () {
        copyText(window.location.href).then(function () {
          showToast('链接已复制');
        });
      });
    }

    // 文末话题标签轻提示
    document.querySelectorAll('.xh-tag-pill, .xh-game-tag').forEach(function (tag) {
      tag.addEventListener('click', function (e) {
        var href = tag.getAttribute('href');
        if (!href || href === '#' || href.indexOf('#') === 0 && href.length === 1) {
          e.preventDefault();
          var label = tag.textContent.replace(/\s+/g, ' ').trim();
          showToast('话题「' + label + '」已收录本篇攻略');
        }
      });
    });

    // 作者关注按钮（主作者栏 + 次级粘性条双向实时同步）
    var followBtns = Array.prototype.slice.call(
      document.querySelectorAll('.xh-follow-btn, .xh-mini-follow, [data-action="toggle-follow"]')
    );
    if (followBtns.length) {
      if (state.followed === null) {
        state.followed = followBtns[0].classList.contains('is-followed');
      }
      function syncFollowUI() {
        followBtns.forEach(function (btn) {
          btn.classList.toggle('is-followed', Boolean(state.followed));
          btn.textContent = state.followed ? '已关注' : '+ 关注';
          btn.setAttribute('aria-pressed', String(Boolean(state.followed)));
        });
      }
      syncFollowUI();
      followBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.followed = !state.followed;
          saveState(state);
          syncFollowUI();
          showToast(state.followed ? '已关注作者' : '已取消关注');
        });
      });
    }
  }

  /* ---------- 5. 右侧悬浮竖向阅读进度条 + 次级作者条渐显 + 窄屏抽屉 ---------- */
  function initScrollAndProgress() {
    var subbar = document.querySelector('.xh-post-subbar');
    var authorRow = document.querySelector('.xh-author-row') || document.querySelector('.xh-title');
    var vprogress = document.getElementById('xh-vprogress') || document.querySelector('.xh-vprogress');
    var pctEl = document.getElementById('xh-vp-pct') || (vprogress && vprogress.querySelector('.xh-vp-pct'));
    var stepCountEl = document.getElementById('xh-vp-step-count') || (vprogress && vprogress.querySelector('.xh-vp-step-count'));
    var fillEl = document.getElementById('xh-vp-fill') || (vprogress && vprogress.querySelector('.xh-vp-fill'));
    var vpItems = vprogress ? Array.prototype.slice.call(vprogress.querySelectorAll('.xh-vp-item')) : [];
    var blocks = Array.prototype.slice.call(document.querySelectorAll('.xh-block, .hb-block'));

    // 窄屏自动确保存在小竖标按钮与遮罩层
    var fab = document.getElementById('xh-vp-fab') || document.querySelector('.xh-vp-fab');
    var backdrop = document.getElementById('xh-vp-backdrop') || document.querySelector('.xh-vp-backdrop');
    if (vprogress && !fab) {
      fab = document.createElement('button');
      fab.type = 'button';
      fab.id = 'xh-vp-fab';
      fab.className = 'xh-vp-fab';
      fab.setAttribute('aria-label', '展开阅读进度导航');
      fab.textContent = '进度 0%';
      document.body.appendChild(fab);
    }
    if (vprogress && !backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'xh-vp-backdrop';
      backdrop.className = 'xh-vp-backdrop';
      document.body.appendChild(backdrop);
    }
    var closeDrawerBtn = vprogress ? vprogress.querySelector('.xh-vp-drawer-close') : null;
    if (vprogress && !closeDrawerBtn) {
      closeDrawerBtn = document.createElement('button');
      closeDrawerBtn.type = 'button';
      closeDrawerBtn.className = 'xh-vp-drawer-close';
      closeDrawerBtn.setAttribute('aria-label', '收起进度条');
      closeDrawerBtn.textContent = '×';
      vprogress.appendChild(closeDrawerBtn);
    }

    function openDrawer() {
      if (!vprogress) return;
      vprogress.classList.add('is-drawer-open');
      if (backdrop) backdrop.classList.add('is-open');
      if (fab) fab.classList.add('is-hidden');
    }

    function closeDrawer() {
      if (!vprogress) return;
      vprogress.classList.remove('is-drawer-open');
      if (backdrop) backdrop.classList.remove('is-open');
      if (fab) fab.classList.remove('is-hidden');
    }

    if (fab) fab.addEventListener('click', openDrawer);
    if (backdrop) backdrop.addEventListener('click', closeDrawer);
    if (closeDrawerBtn) closeDrawerBtn.addEventListener('click', closeDrawer);

    vpItems.forEach(function (item) {
      item.addEventListener('click', function () {
        if (window.innerWidth < 1180) closeDrawer();
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && vprogress && vprogress.classList.contains('is-drawer-open')) {
        closeDrawer();
      }
    });

    function update() {
      var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;

      // 1) 次级粘性条滚过作者区后渐显小作者信息
      if (subbar && authorRow) {
        var passed = authorRow.getBoundingClientRect().bottom <= 116;
        subbar.classList.toggle('is-scrolled', passed);
      }

      // 2) 全文阅读进度（以文章末尾或整页底部为 100%）
      var articleEl = document.querySelector('.xh-article');
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      if (articleEl) {
        var articleBottom = articleEl.offsetTop + articleEl.offsetHeight - window.innerHeight * 0.65;
        if (articleBottom > 240) {
          maxScroll = Math.min(maxScroll, articleBottom);
        }
      }
      var pct = Math.min(100, Math.max(0, Math.round((scrollTop / maxScroll) * 100)));

      if (pctEl) pctEl.textContent = pct + '%';
      if (fillEl) fillEl.style.height = pct + '%';
      if (fab) fab.textContent = '进度 ' + pct + '%';

      // 3) 5 大板块激活与已读判定
      if (blocks.length && vpItems.length) {
        var activeIdx = 0;
        for (var i = 0; i < blocks.length; i++) {
          if (blocks[i].getBoundingClientRect().top <= 165) {
            activeIdx = i;
          }
        }
        if (pct >= 99) activeIdx = blocks.length - 1;

        vpItems.forEach(function (item, idx) {
          item.classList.toggle('is-active', idx === activeIdx);
          item.classList.toggle('is-done', idx < activeIdx);
        });
        if (stepCountEl) {
          stepCountEl.textContent = (activeIdx + 1) + '/' + blocks.length;
        }
      }
    }

    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        update();
      });
    }, { passive: true });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1180) closeDrawer();
      update();
    }, { passive: true });

    update();
  }

  /* ---------- 6. 评论区 + 底部吸顶三联互动 + 持久化 ---------- */
  function initCommentsAndBottomBar(state) {
    var listEl = document.getElementById('xh-comments-list') || document.querySelector('.xh-comments-list');
    var countEl = document.getElementById('comment-count');
    var barCommentCountEl = document.getElementById('bar-comment-count');
    var inputWrap = document.querySelector('.xh-input-wrap');
    var inputEl = document.getElementById('xh-comment-input') || document.querySelector('.xh-comment-input');
    var sendBtn = document.getElementById('xh-send-btn') || document.querySelector('.xh-send-btn');
    var replyBanner = document.getElementById('xh-replying-banner') || document.querySelector('.xh-replying-banner');
    var replyBannerText = document.getElementById('xh-replying-text') || (replyBanner && replyBanner.querySelector('.xh-replying-text'));
    var replyCancelBtn = document.getElementById('xh-replying-cancel') || (replyBanner && replyBanner.querySelector('.xh-replying-cancel'));

    var postLikeBtn = document.getElementById('post-like-btn');
    var postLikeNum = document.getElementById('post-like-count') || (postLikeBtn && postLikeBtn.querySelector('.xh-bar-label'));
    var postFavBtn = document.getElementById('post-fav-btn');
    var postFavLabel = document.getElementById('post-fav-label') || (postFavBtn && postFavBtn.querySelector('.xh-bar-label'));
    var commentJumpBtn = document.getElementById('post-comment-jump');

    var replyTarget = null; // { commentId, toUser }

    // 计算初始预设评论基准值（在挂载 userComments 之前读取）
    var presetItems = listEl ? listEl.querySelectorAll('.xh-comment-item').length : 0;
    var presetReplies = listEl ? listEl.querySelectorAll('.xh-reply-item').length : 0;
    var baseMainCount = countEl && countEl.hasAttribute('data-base-count')
      ? parseInt(countEl.getAttribute('data-base-count'), 10)
      : presetItems;
    if (isNaN(baseMainCount)) baseMainCount = presetItems;

    var baseTotalCount = barCommentCountEl && barCommentCountEl.hasAttribute('data-base-total')
      ? parseInt(barCommentCountEl.getAttribute('data-base-total'), 10)
      : (baseMainCount + presetReplies);
    if (isNaN(baseTotalCount)) baseTotalCount = baseMainCount + presetReplies;

    function countUserReplies() {
      var n = 0;
      Object.keys(state.userReplies).forEach(function (cid) {
        if (Array.isArray(state.userReplies[cid])) n += state.userReplies[cid].length;
      });
      return n;
    }

    function syncCommentCounts() {
      var userMain = state.userComments.length;
      var userRep = countUserReplies();
      var displayMain = baseMainCount + userMain;
      var displayTotal = baseTotalCount + userMain + userRep;

      if (countEl) countEl.textContent = String(displayMain);
      if (barCommentCountEl) barCommentCountEl.textContent = String(displayTotal);
      if (inputEl && !replyTarget) {
        inputEl.placeholder = '评论 (已有' + displayTotal + '条评论)';
      }
    }

    // 底部三联：帖子点赞持久化
    if (postLikeBtn && postLikeNum) {
      var baseLikes = parseInt(postLikeBtn.getAttribute('data-base-likes') || postLikeNum.textContent, 10);
      if (isNaN(baseLikes)) baseLikes = 0;
      function syncPostLike() {
        postLikeBtn.classList.toggle('is-active', Boolean(state.postLiked));
        postLikeBtn.setAttribute('aria-pressed', String(Boolean(state.postLiked)));
        postLikeNum.textContent = String(baseLikes + (state.postLiked ? 1 : 0));
      }
      syncPostLike();
      postLikeBtn.addEventListener('click', function () {
        state.postLiked = !state.postLiked;
        saveState(state);
        syncPostLike();
      });
    }

    // 底部三联：帖子收藏持久化
    if (postFavBtn && postFavLabel) {
      if (state.postFaved === null) {
        state.postFaved = postFavBtn.classList.contains('is-active');
      }
      function syncPostFav() {
        postFavBtn.classList.toggle('is-active', Boolean(state.postFaved));
        postFavBtn.setAttribute('aria-pressed', String(Boolean(state.postFaved)));
        postFavLabel.textContent = state.postFaved ? '已收藏' : '收藏';
      }
      syncPostFav();
      postFavBtn.addEventListener('click', function () {
        state.postFaved = !state.postFaved;
        saveState(state);
        syncPostFav();
        showToast(state.postFaved ? '已收藏到学习书架' : '已取消收藏');
      });
    }

    // 底部三联：评论气泡平滑滚到评论区
    if (commentJumpBtn) {
      commentJumpBtn.addEventListener('click', function () {
        var commentsSec = document.getElementById('comments') || document.querySelector('.xh-comments');
        if (commentsSec) {
          commentsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    // 构造单条楼中楼 DOM
    function buildReplyNode(reply, commentId) {
      var div = document.createElement('div');
      div.className = 'xh-reply-item';
      var html = '<span class="xh-reply-user">' + escapeHtml(reply.author || '学友') + '</span>';
      if (reply.isAuthor) {
        html += ' <span class="xh-badge-author">作者</span>';
      }
      if (reply.toUser) {
        html += '<span class="xh-reply-sep">回复</span><span class="xh-reply-user">' + escapeHtml(reply.toUser) + '</span>';
      }
      html += '：' + escapeHtml(reply.text);
      html += '<span class="xh-reply-time">' + escapeHtml((reply.time || '刚刚') + '·' + (reply.location || '本机')) + '</span>';
      html += '<button type="button" class="xh-reply-inline-btn" data-reply-cid="' + escapeHtml(commentId) + '" data-reply-user="' + escapeHtml(reply.author || '学友') + '">回复</button>';
      div.innerHTML = html;
      return div;
    }

    // 构造用户自发主评 / 学习笔记 DOM
    function buildUserCommentNode(item) {
      var li = document.createElement('li');
      li.className = 'xh-comment-item';
      li.setAttribute('data-comment-id', item.id);
      var liked = Boolean(state.commentLikes[item.id]);
      var likesCount = (item.likes || 0) + (liked ? 1 : 0);
      var tagHtml = item.tag ? '<span class="xh-c-note-tag">' + escapeHtml(item.tag) + '</span>' : '';
      var initials = (item.author || '学').slice(0, 1);

      li.innerHTML =
        '<div class="xh-c-avatar" aria-hidden="true">' + escapeHtml(initials) + '</div>' +
        '<div class="xh-c-main">' +
          '<div class="xh-c-top">' +
            '<div class="xh-c-user-block">' +
              '<div class="xh-c-user-line">' +
                '<span class="xh-c-name">' + escapeHtml(item.author || '学友') + '</span>' +
                '<span class="xh-lv ' + escapeHtml(item.lvClass || 'lv-black') + '">' + escapeHtml(item.lv || 'Lv.20') + '</span>' +
              '</div>' +
              '<div class="xh-c-time">' + escapeHtml((item.time || '刚刚') + '·' + (item.location || '上海')) + '</div>' +
            '</div>' +
            '<button type="button" class="xh-like-btn' + (liked ? ' is-liked' : '') + '" data-base-likes="' + (item.likes || 0) + '" aria-label="点赞" aria-pressed="' + String(liked) + '">' +
              THUMB_SVG +
              '<span class="xh-like-num">' + likesCount + '</span>' +
            '</button>' +
          '</div>' +
          '<div class="xh-c-body">' + tagHtml + escapeHtml(item.text) + '</div>' +
          '<div class="xh-c-actions">' +
            '<button type="button" class="xh-reply-trigger" data-reply-cid="' + escapeHtml(item.id) + '" data-reply-user="' + escapeHtml(item.author || '学友') + '">回复</button>' +
          '</div>' +
          '<div class="xh-replies"></div>' +
        '</div>';
      return li;
    }

    function insertAfterPinned(node) {
      if (!listEl) return;
      var pinned = listEl.querySelectorAll('.xh-comment-item.is-pinned');
      if (pinned.length) {
        var lastPinned = pinned[pinned.length - 1];
        lastPinned.insertAdjacentElement('afterend', node);
      } else {
        listEl.insertBefore(node, listEl.firstChild);
      }
    }

    // 恢复本地持久化的每条预设评论点赞状态
    function hydratePresetCommentLikes() {
      if (!listEl) return;
      listEl.querySelectorAll('.xh-comment-item').forEach(function (itemEl) {
        var cid = itemEl.getAttribute('data-comment-id');
        var btn = itemEl.querySelector('.xh-like-btn');
        var numEl = btn && btn.querySelector('.xh-like-num');
        if (!cid || !btn || !numEl) return;
        var base = parseInt(btn.getAttribute('data-base-likes') || numEl.textContent, 10);
        if (isNaN(base)) base = 0;
        btn.setAttribute('data-base-likes', String(base));
        var liked = Boolean(state.commentLikes[cid]);
        btn.classList.toggle('is-liked', liked);
        btn.setAttribute('aria-pressed', String(liked));
        numEl.textContent = String(base + (liked ? 1 : 0));
      });
    }

    // 恢复本地持久化的用户评论与楼中楼回复
    function hydrateUserContent() {
      if (!listEl) return;
      // userComments 按时间正序存储，插在置顶之后时顺序插入使最新在上
      state.userComments.forEach(function (item) {
        var li = buildUserCommentNode(item);
        insertAfterPinned(li);
        renderMathIn(li);
      });

      Object.keys(state.userReplies).forEach(function (cid) {
        var replies = state.userReplies[cid];
        if (!Array.isArray(replies) || !replies.length) return;
        var itemEl = listEl.querySelector('.xh-comment-item[data-comment-id="' + cid.replace(/"/g, '\\"') + '"]');
        if (!itemEl) return;
        var repliesBox = itemEl.querySelector('.xh-replies');
        if (!repliesBox) {
          repliesBox = document.createElement('div');
          repliesBox.className = 'xh-replies';
          var main = itemEl.querySelector('.xh-c-main');
          if (main) main.appendChild(repliesBox);
        }
        replies.forEach(function (rep) {
          var node = buildReplyNode(rep, cid);
          repliesBox.appendChild(node);
          renderMathIn(node);
        });
      });
    }

    hydratePresetCommentLikes();
    hydrateUserContent();
    syncCommentCounts();

    // 回复态控制
    function setReplyTarget(cid, toUser) {
      replyTarget = { commentId: cid, toUser: toUser };
      if (replyBanner) replyBanner.classList.add('is-active');
      if (replyBannerText) replyBannerText.textContent = '回复 @' + toUser;
      if (inputEl) {
        inputEl.placeholder = '回复 @' + toUser + '...';
        inputEl.focus();
      }
    }

    function clearReplyTarget() {
      replyTarget = null;
      if (replyBanner) replyBanner.classList.remove('is-active');
      syncCommentCounts();
    }

    if (replyCancelBtn) {
      replyCancelBtn.addEventListener('click', clearReplyTarget);
    }

    // 评论区事件委托：单条点赞 + 点击回复
    if (listEl) {
      listEl.addEventListener('click', function (e) {
        var likeBtn = e.target.closest('.xh-like-btn');
        if (likeBtn) {
          var itemEl = likeBtn.closest('.xh-comment-item');
          var cid = itemEl && itemEl.getAttribute('data-comment-id');
          if (!cid) return;
          var next = !state.commentLikes[cid];
          state.commentLikes[cid] = next;
          saveState(state);
          var base = parseInt(likeBtn.getAttribute('data-base-likes') || '0', 10) || 0;
          likeBtn.classList.toggle('is-liked', next);
          likeBtn.setAttribute('aria-pressed', String(next));
          var numEl = likeBtn.querySelector('.xh-like-num');
          if (numEl) numEl.textContent = String(base + (next ? 1 : 0));
          return;
        }

        var repBtn = e.target.closest('.xh-reply-trigger, .xh-reply-inline-btn');
        if (repBtn) {
          var targetCid = repBtn.getAttribute('data-reply-cid');
          var targetUser = repBtn.getAttribute('data-reply-user') || '学友';
          if (!targetCid) {
            var host = repBtn.closest('.xh-comment-item');
            targetCid = host && host.getAttribute('data-comment-id');
          }
          if (targetCid) {
            setReplyTarget(targetCid, targetUser);
          }
        }
      });
    }

    // 发布一条主评论或学习笔记（供底部栏与顶部「发布笔记」共同调用）
    function publishMainComment(text, tag) {
      if (!listEl) return;
      var trimmed = String(text || '').trim();
      if (!trimmed) {
        showToast('请先写点内容再发送');
        return false;
      }
      var newItem = {
        id: 'uc-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        author: '我（学习者）',
        lv: 'Lv.20',
        lvClass: 'lv-black',
        time: formatNow(),
        location: '上海',
        tag: tag || '',
        text: trimmed,
        likes: 0
      };
      state.userComments.push(newItem);
      saveState(state);

      var li = buildUserCommentNode(newItem);
      insertAfterPinned(li);
      renderMathIn(li);
      syncCommentCounts();

      li.classList.add('is-flash');
      li.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(function () { li.classList.remove('is-flash'); }, 1400);
      showToast(tag ? '学习笔记已发布并上墙' : '评论已发布');
      return true;
    }

    // 发布一条楼中楼追评
    function publishReply(commentId, toUser, text) {
      if (!listEl) return false;
      var trimmed = String(text || '').trim();
      if (!trimmed) {
        showToast('请先输入回复内容');
        return false;
      }
      var itemEl = listEl.querySelector('.xh-comment-item[data-comment-id="' + commentId.replace(/"/g, '\\"') + '"]');
      if (!itemEl) {
        return publishMainComment(trimmed, '');
      }
      var rep = {
        author: '我（学习者）',
        isAuthor: false,
        toUser: toUser || '',
        text: trimmed,
        time: formatNow(),
        location: '上海'
      };
      if (!Array.isArray(state.userReplies[commentId])) {
        state.userReplies[commentId] = [];
      }
      state.userReplies[commentId].push(rep);
      saveState(state);

      var repliesBox = itemEl.querySelector('.xh-replies');
      if (!repliesBox) {
        repliesBox = document.createElement('div');
        repliesBox.className = 'xh-replies';
        var main = itemEl.querySelector('.xh-c-main');
        if (main) main.appendChild(repliesBox);
      }
      var node = buildReplyNode(rep, commentId);
      repliesBox.appendChild(node);
      renderMathIn(node);
      syncCommentCounts();

      itemEl.classList.add('is-flash');
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(function () { itemEl.classList.remove('is-flash'); }, 1400);
      showToast('回复已发送');
      return true;
    }

    // 底部输入框聚焦展开「发送」按钮 + 提交逻辑
    function handleSubmitFromBottom() {
      if (!inputEl) return;
      var val = inputEl.value;
      var ok = replyTarget
        ? publishReply(replyTarget.commentId, replyTarget.toUser, val)
        : publishMainComment(val, '');
      if (ok) {
        inputEl.value = '';
        if (inputWrap) inputWrap.classList.remove('has-value');
        clearReplyTarget();
        inputEl.blur();
      }
    }

    if (inputEl && inputWrap) {
      inputEl.addEventListener('focus', function () {
        inputWrap.classList.add('is-focused');
      });
      inputEl.addEventListener('blur', function () {
        setTimeout(function () {
          if (document.activeElement !== inputEl) {
            inputWrap.classList.remove('is-focused');
          }
        }, 140);
      });
      inputEl.addEventListener('input', function () {
        inputWrap.classList.toggle('has-value', inputEl.value.trim().length > 0);
      });
      inputEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handleSubmitFromBottom();
        } else if (e.key === 'Escape' && replyTarget) {
          clearReplyTarget();
        }
      });
    }

    if (sendBtn) {
      // 防止点击发送时输入框提前 blur 收起按钮
      sendBtn.addEventListener('mousedown', function (e) {
        e.preventDefault();
      });
      sendBtn.addEventListener('click', handleSubmitFromBottom);
    }

    return {
      publishMainComment: publishMainComment
    };
  }

  /* ---------- 7. 轻量「发布笔记」浮层 ---------- */
  function initNoteModal(onPublish) {
    var modal = document.getElementById('xh-note-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'xh-note-modal';
      modal.className = 'xh-note-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '发布学习笔记');
      modal.hidden = true;
      modal.innerHTML =
        '<div class="xh-note-sheet">' +
          '<div class="xh-note-head">' +
            '<h3 class="xh-note-title">发布学习笔记（直接上墙至评论区）</h3>' +
            '<button type="button" class="xh-note-close" aria-label="关闭">×</button>' +
          '</div>' +
          '<div class="xh-note-body">' +
            '<div class="xh-note-tags" role="radiogroup" aria-label="笔记分类">' +
              '<button type="button" class="xh-note-tag-opt is-selected" data-tag="学习笔记">学习笔记</button>' +
              '<button type="button" class="xh-note-tag-opt" data-tag="易错自省">易错自省</button>' +
              '<button type="button" class="xh-note-tag-opt" data-tag="考前速记">考前速记</button>' +
              '<button type="button" class="xh-note-tag-opt" data-tag="疑问待查">疑问待查</button>' +
            '</div>' +
            '<textarea class="xh-note-textarea" id="xh-note-textarea" placeholder="记下你对某一段汉语讲解的感受、想删改的例子，或者想追问的科学细节..."></textarea>' +
          '</div>' +
          '<div class="xh-note-foot">' +
            '<span class="xh-note-hint">本地自动保存 · Ctrl + Enter 快捷发布</span>' +
            '<div class="xh-note-btns">' +
              '<button type="button" class="xh-btn-ghost" data-note-cancel>取消</button>' +
              '<button type="button" class="xh-btn-primary" data-note-submit>发布并上墙</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);
    }

    var textarea = modal.querySelector('#xh-note-textarea') || modal.querySelector('textarea');
    var closeBtn = modal.querySelector('.xh-note-close');
    var cancelBtn = modal.querySelector('[data-note-cancel]');
    var submitBtn = modal.querySelector('[data-note-submit]');
    var tagOpts = Array.prototype.slice.call(modal.querySelectorAll('.xh-note-tag-opt'));
    var selectedTag = '学习笔记';
    var lastTrigger = null;

    tagOpts.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedTag = btn.getAttribute('data-tag') || '学习笔记';
        tagOpts.forEach(function (b) { b.classList.toggle('is-selected', b === btn); });
      });
    });

    function openModal(trigger) {
      lastTrigger = trigger || null;
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
      document.body.style.overflow = 'hidden';
      if (textarea) setTimeout(function () { textarea.focus(); }, 60);
    }

    function closeModal() {
      modal.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(function () {
        if (!modal.classList.contains('is-open')) modal.hidden = true;
      }, 170);
      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        lastTrigger.focus();
        lastTrigger = null;
      }
    }

    function submit() {
      if (!textarea) return;
      var val = textarea.value.trim();
      if (!val) {
        showToast('请先写一条学习笔记');
        textarea.focus();
        return;
      }
      if (typeof onPublish === 'function' && onPublish(val, selectedTag)) {
        textarea.value = '';
        closeModal();
      }
    }

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (submitBtn) submitBtn.addEventListener('click', submit);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });
    if (textarea) {
      textarea.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
    });

    return openModal;
  }

  /* ---------- 8. 84vw 居中毛玻璃原卷核对弹层 ---------- */
  function initRefModal() {
    var modal = document.getElementById('ref-modal');
    if (!modal) return;
    var stage = modal.querySelector('.ref-modal-stage');
    var img = document.getElementById('ref-modal-img');
    var cap = document.getElementById('ref-modal-caption');
    var closeBtn = document.getElementById('ref-modal-close');
    var tabs = Array.prototype.slice.call(modal.querySelectorAll('.ref-tab'));
    if (!img) return;

    var refs = Object.assign({}, REF_MAP, window.PAGE_REF_MAP || {}, window.XH_REFS || {});
    var tabKeys = tabs.map(function (t) { return t.getAttribute('data-key'); });
    var currentKey = tabKeys[0] || 'hw05q1';
    var lastFocus = null;

    function resetStage() {
      if (stage) {
        stage.classList.remove('is-zoomed');
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
      }
    }

    function showKey(key) {
      var fallbackKey = tabKeys[0] || 'hw05q1';
      var item = refs[key] || refs[fallbackKey] || REF_MAP.hw05q1;
      currentKey = refs[key] ? key : fallbackKey;
      resetStage();
      img.src = item.src;
      img.alt = item.cap;
      if (cap) {
        cap.textContent = item.cap + '（点击图片切换原尺寸放大 · 键盘 ←/→ 快速切页）';
      }
      tabs.forEach(function (t) {
        var active = t.getAttribute('data-key') === currentKey;
        t.classList.toggle('is-active', active);
        if (active && typeof t.scrollIntoView === 'function') {
          t.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
        }
      });
    }

    function showDirectImage(src, captionText) {
      currentKey = '';
      resetStage();
      img.src = src;
      img.alt = captionText || '原题高清附图';
      if (cap) {
        cap.textContent = (captionText || '原题高清附图') + '（点击图片切换原尺寸放大 · 按 Esc 关闭）';
      }
      tabs.forEach(function (t) {
        t.classList.remove('is-active');
      });
    }

    img.addEventListener('click', function () {
      if (stage) stage.classList.toggle('is-zoomed');
    });

    function revealModal(trigger) {
      lastFocus = trigger || null;
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
      document.body.style.overflow = 'hidden';
      if (closeBtn) closeBtn.focus();
    }

    function openModal(key, trigger) {
      showKey(key || tabKeys[0] || 'hw05q1');
      revealModal(trigger);
    }

    function openDirectModal(src, captionText, trigger) {
      if (!src) return;
      showDirectImage(src, captionText);
      revealModal(trigger);
    }

    function closeModal() {
      modal.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(function () {
        if (!modal.classList.contains('is-open')) {
          modal.hidden = true;
          img.src = '';
        }
      }, 170);
      if (lastFocus && typeof lastFocus.focus === 'function') {
        lastFocus.focus();
        lastFocus = null;
      }
    }

    document.querySelectorAll('#open-ref-btn, [data-action="open-ref"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openModal(btn.getAttribute('data-ref') || tabKeys[0] || 'hw05q1', btn);
      });
    });

    document.querySelectorAll('.ref-link, .xh-ref-link').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openModal(btn.getAttribute('data-ref'), btn);
      });
    });

    // 同页内嵌原题附图 (.xh-prob-img / .xh-prob-img img) 点击即复用 84vw 居中毛玻璃弹层高清放大
    document.querySelectorAll('img.xh-prob-img, .xh-prob-img img').forEach(function (imgEl) {
      imgEl.addEventListener('click', function () {
        var host = imgEl.closest('.xh-prob-img');
        var refKey = imgEl.getAttribute('data-ref') || (host && host.getAttribute('data-ref'));
        if (refKey && refs[refKey]) {
          openModal(refKey, imgEl);
          return;
        }
        var figCap = host && host.querySelector('figcaption');
        var probBox = imgEl.closest('.xh-prob');
        var probSrc = probBox && probBox.querySelector('.xh-prob-src');
        var captionText =
          (figCap && figCap.textContent.trim()) ||
          imgEl.getAttribute('alt') ||
          (probSrc && probSrc.textContent.trim()) ||
          '原题高清附图';
        openDirectModal(imgEl.getAttribute('src') || imgEl.currentSrc, captionText, imgEl);
      });
    });

    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        showKey(t.getAttribute('data-key'));
      });
    });

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (!modal.classList.contains('is-open')) return;
      if (e.key === 'Escape') {
        closeModal();
      } else if (e.key === 'ArrowRight' && tabKeys.length > 1) {
        var curR = tabKeys.indexOf(currentKey);
        var idxNext = curR >= 0 ? (curR + 1) % tabKeys.length : 0;
        showKey(tabKeys[idxNext]);
      } else if (e.key === 'ArrowLeft' && tabKeys.length > 1) {
        var curL = tabKeys.indexOf(currentKey);
        var idxPrev = curL >= 0 ? (curL - 1 + tabKeys.length) % tabKeys.length : tabKeys.length - 1;
        showKey(tabKeys[idxPrev]);
      }
    });
  }

  /* ---------- 9. 辅助控件：打印与 6 题快测显隐 ---------- */
  function initAuxControls() {
    document.querySelectorAll('#print-btn, [data-action="print"]').forEach(function (btn) {
      btn.addEventListener('click', function () { window.print(); });
    });

    var qBtn = document.getElementById('quiz-toggle-btn');
    var qBox = document.getElementById('quiz-box');
    if (qBtn && qBox) {
      qBtn.addEventListener('click', function () {
        var hidden = qBox.classList.toggle('is-quiz-hidden');
        qBtn.setAttribute('aria-pressed', String(hidden));
        qBtn.textContent = hidden ? '显示全部答案' : '隐藏答案做闭卷测试';
      });
    }
  }

  /* ---------- 10. 天宫绩效 · 顶栏低调入口与 84vw 开放式无框看板 ---------- */
  function initTiangongOrg() {
    var navRight = document.querySelector('.xh-nav-right');
    var publishBtn = document.getElementById('xh-publish-btn') || document.querySelector('.xh-publish-btn');
    var orgBtn = document.getElementById('xh-org-btn');

    if (!orgBtn && navRight) {
      orgBtn = document.createElement('button');
      orgBtn.type = 'button';
      orgBtn.id = 'xh-org-btn';
      orgBtn.className = 'xh-org-btn';
      orgBtn.setAttribute('aria-label', '打开天宫绩效看板');
      orgBtn.innerHTML = '<span class="xh-org-dot" aria-hidden="true"></span><span>天宫绩效</span>';
      if (publishBtn && publishBtn.parentNode === navRight) {
        navRight.insertBefore(orgBtn, publishBtn);
      } else {
        navRight.insertBefore(orgBtn, navRight.firstChild);
      }
    }
    if (!orgBtn) return;

    var dotEl = orgBtn.querySelector('.xh-org-dot');
    var modal = document.getElementById('xh-org-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'xh-org-modal';
      modal.className = 'xh-org-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '天宫大厂多智能体绩效看板');
      modal.hidden = true;
      modal.innerHTML =
        '<div class="xh-org-sheet">' +
          '<div class="xh-org-bar">' +
            '<div class="xh-org-bar-left">' +
              '<h2 class="xh-org-bar-title" id="xh-org-title">天宫绩效考核看板</h2>' +
              '<div class="xh-org-bar-sub" id="xh-org-sub">正在载入组织绩效台账...</div>' +
            '</div>' +
            '<div class="xh-org-bar-right">' +
              '<button type="button" class="xh-org-refresh" id="xh-org-refresh">刷新台账</button>' +
              '<button type="button" class="xh-org-close" id="xh-org-close">返回 / 关闭 (Esc)</button>' +
            '</div>' +
          '</div>' +
          '<div class="xh-org-body" id="xh-org-body">' +
            '<div class="xh-org-empty">正在读取实时绩效数据...</div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);
    }

    var titleEl = document.getElementById('xh-org-title');
    var subEl = document.getElementById('xh-org-sub');
    var bodyEl = document.getElementById('xh-org-body');
    var closeBtn = document.getElementById('xh-org-close');
    var refreshBtn = document.getElementById('xh-org-refresh');
    var lastTrigger = null;
    var cachedData = null;

    var EVENT_TYPE_LABEL = {
      promote: '升职加薪',
      whip: '抽鞭督办',
      fire: '解雇淘汰',
      audit: '抽查问责',
      dispatch: '派单冲刺'
    };

    function formatIsoTime(ts) {
      if (!ts) return '未知';
      return String(ts).replace('T', ' ').replace(/\+08:00$/, '');
    }

    function getAgentKind(agent, redline) {
      var whipped = agent.status === 'whipped' || (Number(agent.whipCount) > 0 && Number(agent.kpi) < redline);
      if (whipped) return 'whipped';
      var promoted =
        agent.status === 'promoted' ||
        Number(agent.bonus) > 0 ||
        /已晋升|晋升/.test(String(agent.title || '')) ||
        (Number(agent.kpi) >= redline && Number(agent.whipCount || 0) === 0);
      if (promoted) return 'promoted';
      return 'sprint';
    }

    function updateNavDot(data) {
      if (!dotEl || !data || !Array.isArray(data.agents)) return;
      var redline = (data.company && Number(data.company.kpiRedline)) || 90;
      var hasWhipped = data.agents.some(function (a) {
        return getAgentKind(a, redline) === 'whipped';
      });
      dotEl.classList.toggle('is-alert', hasWhipped);
      orgBtn.title = hasWhipped ? '天宫绩效看板（当前有返工抽鞭督办项）' : '天宫绩效看板（全员达标运行中）';
    }

    function fetchOrgData() {
      if (
        window.location &&
        window.location.protocol === 'file:' &&
        window.TIANGONG_ORG &&
        typeof window.TIANGONG_ORG === 'object'
      ) {
        return Promise.resolve({ data: window.TIANGONG_ORG, source: '离线内联台账' });
      }
      var url = './data/tiangong_org_state.json?t=' + Date.now();
      if (typeof window.fetch === 'function') {
        return window.fetch(url, { cache: 'no-store' })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.text();
          })
          .then(function (txt) {
            var json = JSON.parse(String(txt || '').replace(/^\uFEFF/, ''));
            return { data: json, source: '实时 JSON 台账' };
          })
          .catch(function () {
            if (window.TIANGONG_ORG && typeof window.TIANGONG_ORG === 'object') {
              return { data: window.TIANGONG_ORG, source: '本地离线快照' };
            }
            return { data: null, source: '' };
          });
      }
      if (window.TIANGONG_ORG && typeof window.TIANGONG_ORG === 'object') {
        return Promise.resolve({ data: window.TIANGONG_ORG, source: '本地离线快照' });
      }
      return Promise.resolve({ data: null, source: '' });
    }

    function renderOrgBoard(data, sourceLabel) {
      if (!data) {
        if (bodyEl) {
          bodyEl.innerHTML = '<div class="xh-org-empty">暂未读取到天宫绩效台账（请通过本地 HTTP 服务打开，或等待构建注入离线快照）。</div>';
        }
        return;
      }

      cachedData = data;
      updateNavDot(data);

      var company = data.company || {};
      var agents = Array.isArray(data.agents) ? data.agents : [];
      var fired = Array.isArray(data.fired) ? data.fired : [];
      var events = Array.isArray(data.events) ? data.events : [];
      var redline = Number(company.kpiRedline) || 90;

      var promotedCount = 0;
      var whippedCount = 0;
      var totalKpi = 0;
      var totalBonus = 0;
      agents.forEach(function (a) {
        var k = getAgentKind(a, redline);
        if (k === 'promoted') promotedCount++;
        if (k === 'whipped') whippedCount++;
        totalKpi += Number(a.kpi) || 0;
        totalBonus += Number(a.bonus) || 0;
      });
      var avgKpi = agents.length ? Math.round((totalKpi / agents.length) * 10) / 10 : 0;

      if (titleEl) {
        titleEl.textContent = company.name || '天宫绩效考核看板';
      }
      if (subEl) {
        subEl.innerHTML =
          '<span>更新时间：' + escapeHtml(formatIsoTime(data.updatedAt)) + '</span>' +
          '<span>数据源：' + escapeHtml(sourceLabel || '实时台账') + '</span>' +
          (totalBonus > 0 ? '<span>累计嘉奖：+' + escapeHtml(totalBonus) + ' 积分</span>' : '');
      }

      // 1) 顶部概览条（无框指标 + 90 分 KPI 生死线标尺）
      var html = '';
      html += '<section class="xh-org-overview">';
      html += '<p class="xh-org-meta-line">';
      if (company.chairman) html += '<b>董事长：</b>' + escapeHtml(company.chairman) + '　·　';
      if (company.ceo) html += '<b>总控：</b>' + escapeHtml(company.ceo) + '　·　';
      if (company.overseer) html += '<b>监工：</b>' + escapeHtml(company.overseer);
      if (company.mission) html += '<br><b>核心使命：</b>' + escapeHtml(company.mission);
      html += '</p>';

      html += '<div class="xh-org-metrics">' +
        '<div class="xh-org-metric"><div class="xh-org-metric-label">KPI 生死线</div><div class="xh-org-metric-val is-red">' + escapeHtml(redline) + '<small>分</small></div></div>' +
        '<div class="xh-org-metric"><div class="xh-org-metric-label">现役在岗</div><div class="xh-org-metric-val">' + agents.length + '<small>人</small></div></div>' +
        '<div class="xh-org-metric"><div class="xh-org-metric-label">达标 / 已晋升</div><div class="xh-org-metric-val is-green">' + promotedCount + '<small>人</small></div></div>' +
        '<div class="xh-org-metric"><div class="xh-org-metric-label">抽鞭返工中</div><div class="xh-org-metric-val is-red">' + whippedCount + '<small>人</small></div></div>' +
        '<div class="xh-org-metric"><div class="xh-org-metric-label">已解雇耻辱柱</div><div class="xh-org-metric-val is-amber">' + fired.length + '<small>人</small></div></div>' +
      '</div>';

      var clampedAvg = Math.max(0, Math.min(100, avgKpi));
      var clampedRed = Math.max(0, Math.min(100, redline));
      html += '<div class="xh-redline-bar">' +
        '<div class="xh-redline-head">' +
          '<span>现役团队平均 KPI：<b>' + escapeHtml(avgKpi) + ' / 100</b></span>' +
          '<span>大厂红线：<strong>' + escapeHtml(redline) + ' 分</strong>（未达标抽鞭返工，敷衍直接解雇挂耻辱柱）</span>' +
        '</div>' +
        '<div class="xh-redline-track">' +
          '<div class="xh-redline-fill" style="width:' + clampedAvg + '%"></div>' +
          '<div class="xh-redline-mark" style="left:' + clampedRed + '%" title="KPI ' + escapeHtml(redline) + ' 分生死线"></div>' +
        '</div>' +
        '<div class="xh-redline-scale"><span>0</span><span>60 及格</span><span>' + escapeHtml(redline) + ' 生死红线</span><span>100</span></div>' +
      '</div>';
      html += '</section>';

      // 2) 现役团队绩效考核榜（开放无框行式列表）
      html += '<section class="xh-org-sec">' +
        '<div class="xh-org-sec-head">' +
          '<h3 class="xh-org-sec-title"><span class="xh-org-sec-num">01</span>现役团队绩效考核榜</h3>' +
          '<span class="xh-org-sec-note">左细条色标：绿=晋升/达标 · 蓝=冲刺 · 红=抽鞭返工</span>' +
        '</div>' +
        '<ul class="xh-org-roster">';

      agents.forEach(function (a) {
        var kind = getAgentKind(a, redline);
        var kpi = Math.max(0, Math.min(100, Number(a.kpi) || 0));
        var rankText = a.rankLevel ? ('L' + a.rankLevel) : 'L?';
        var badges = [];

        if (kind === 'whipped') {
          badges.push('<span class="xh-pill is-red">抽鞭 ×' + escapeHtml(a.whipCount || 1) + ' · PUA 返工中</span>');
        } else if (kind === 'promoted') {
          var bonusStr = Number(a.bonus) > 0 ? (' · +' + a.bonus + ' 积分') : '';
          badges.push('<span class="xh-pill is-green">' + escapeHtml(rankText) + ' 达标晋升' + escapeHtml(bonusStr) + '</span>');
        } else {
          var gap = Math.max(0, redline - kpi);
          badges.push('<span class="xh-pill is-blue">冲刺中' + (gap > 0 ? (' · 距 ' + redline + ' 红线差 ' + gap + ' 分') : '') + '</span>');
        }

        if (Array.isArray(a.perks)) {
          a.perks.slice(0, 3).forEach(function (p) {
            badges.push('<span class="xh-pill is-neutral">' + escapeHtml(p) + '</span>');
          });
        }

        html += '<li class="xh-agent-row is-' + kind + '">' +
          '<div class="xh-agent-id">' +
            '<div class="xh-agent-name-line">' +
              '<span class="xh-agent-name">' + escapeHtml(a.name || a.id) + '</span>' +
              '<span class="xh-agent-rank">' + escapeHtml(rankText) + '</span>' +
            '</div>' +
            '<div class="xh-agent-title">' + escapeHtml(a.title || '') + '</div>' +
            '<div class="xh-agent-dept">' + escapeHtml(a.dept || '') + '</div>' +
            (a.model ? '<div class="xh-agent-model">' + escapeHtml(a.model) + '</div>' : '') +
          '</div>' +
          '<div class="xh-agent-kpi-col">' +
            '<div class="xh-agent-kpi-num">' +
              '<span class="xh-agent-kpi-val">' + escapeHtml(kpi) + '</span>' +
              '<span class="xh-agent-kpi-denom">/ 100</span>' +
            '</div>' +
            '<div class="xh-kpi-track">' +
              '<div class="xh-kpi-fill" style="width:' + kpi + '%"></div>' +
              '<div class="xh-kpi-redline" style="left:' + clampedRed + '%" title="90 分生死线"></div>' +
            '</div>' +
            '<div class="xh-agent-progress">当前进度 ' + escapeHtml(Number(a.progress) || 0) + '%' + (a.deliverable ? (' · ' + escapeHtml(a.deliverable)) : '') + '</div>' +
          '</div>' +
          '<div class="xh-agent-detail">' +
            '<div class="xh-agent-badges">' + badges.join('') + '</div>' +
            (a.currentTask ? '<p class="xh-agent-task"><b>当前任务：</b>' + escapeHtml(a.currentTask) + '</p>' : '') +
            (a.lastRemark ? '<p class="xh-agent-remark"><b>天宫评语：</b>' + escapeHtml(a.lastRemark) + '</p>' : '') +
          '</div>' +
        '</li>';
      });
      html += '</ul></section>';

      // 3) 淘汰耻辱柱（开放式红左细条列表）
      if (fired.length) {
        html += '<section class="xh-org-sec">' +
          '<div class="xh-org-sec-head">' +
            '<h3 class="xh-org-sec-title"><span class="xh-org-sec-num">02</span>淘汰耻辱柱（永久下岗）</h3>' +
            '<span class="xh-org-sec-note">共 ' + fired.length + ' 名已汰换前任</span>' +
          '</div>' +
          '<ul class="xh-org-fired">';
        fired.forEach(function (f) {
          html += '<li class="xh-fired-row">' +
            '<div class="xh-fired-head">' +
              '<div><span class="xh-fired-name">' + escapeHtml(f.name || f.id) + '</span>' +
              (f.dept ? '<span class="xh-fired-dept">' + escapeHtml(f.dept) + '</span>' : '') + '</div>' +
              '<div class="xh-fired-kpi">终审 KPI ' + escapeHtml(f.finalKpi != null ? f.finalKpi : '--') + ' · ' + escapeHtml(formatIsoTime(f.firedAt)) + '</div>' +
            '</div>' +
            '<p class="xh-fired-reason"><b>淘汰原因：</b>' + escapeHtml(f.reason || '') + '</p>' +
          '</li>';
        });
        html += '</ul></section>';
      }

      // 4) 实时奖惩与督办日志（倒序时间线）
      if (events.length) {
        var reversed = events.slice().reverse();
        html += '<section class="xh-org-sec">' +
          '<div class="xh-org-sec-head">' +
            '<h3 class="xh-org-sec-title"><span class="xh-org-sec-num">03</span>实时奖惩与督办日志</h3>' +
            '<span class="xh-org-sec-note">按时间倒序 · 最新动态置顶</span>' +
          '</div>' +
          '<ol class="xh-org-events">';
        reversed.forEach(function (ev) {
          var t = String(ev.type || 'audit');
          var tLabel = EVENT_TYPE_LABEL[t] || t;
          html += '<li class="xh-event-item type-' + escapeHtml(t) + '">' +
            '<span class="xh-event-dot" aria-hidden="true"></span>' +
            '<div class="xh-event-meta">' +
              '<span class="xh-event-ts">' + escapeHtml(ev.ts || '') + '</span>' +
              '<span class="xh-event-type">' + escapeHtml(tLabel) + '</span>' +
              (ev.actor ? '<span>' + escapeHtml(ev.actor) + '</span>' : '') +
            '</div>' +
            '<div class="xh-event-title">' + escapeHtml(ev.title || '') + '</div>' +
            (ev.detail ? '<p class="xh-event-detail">' + escapeHtml(ev.detail) + '</p>' : '') +
          '</li>';
        });
        html += '</ol></section>';
      }

      if (bodyEl) bodyEl.innerHTML = html;
    }

    function openOrgModal(trigger) {
      lastTrigger = trigger || null;
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
      document.body.style.overflow = 'hidden';
      if (closeBtn) closeBtn.focus();

      if (cachedData) renderOrgBoard(cachedData, '已缓存');
      fetchOrgData().then(function (res) {
        renderOrgBoard(res.data, res.source);
      });
    }

    function closeOrgModal() {
      modal.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(function () {
        if (!modal.classList.contains('is-open')) modal.hidden = true;
      }, 170);
      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        lastTrigger.focus();
        lastTrigger = null;
      }
    }

    orgBtn.addEventListener('click', function () { openOrgModal(orgBtn); });
    if (closeBtn) closeBtn.addEventListener('click', closeOrgModal);
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        fetchOrgData().then(function (res) {
          renderOrgBoard(res.data, res.source);
          showToast(res.data ? ('天宫绩效台账已刷新（' + res.source + '）') : '未能读取到最新台账');
        });
      });
    }
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeOrgModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) closeOrgModal();
    });

    // 首屏后台静默同步一次顶栏状态灯颜色（零阻塞主帖阅读）
    fetchOrgData().then(function (res) {
      if (res.data) {
        cachedData = res.data;
        updateNavDot(res.data);
      }
    });
  }

  /* ---------- 11. 84vw 开放无框「期末演讲汉语精研 5 大板块总图」弹层 ---------- */
  function initRoadmapModal() {
    var ROADMAP_ROWS = (Array.isArray(window.PAGE_ROADMAP) && window.PAGE_ROADMAP.length) ? window.PAGE_ROADMAP : [
      {
        chapter: '板块 1 · 考纲与 4 支视频破案',
        lectures: '第 1–2 节 · 游戏规则全摊开',
        topics: '0% 劝说红线、Accuracy > Clarity > Interest、Full-ID 权威引用，逐一拆透 4 支课堂与群发视频的拿分招式与反面雷区',
        status: '本帖已精讲（点击直达）',
        kind: 'live',
        href: '#block-0'
      },
      {
        chapter: '板块 2 · 肠道双暗线与热量错算',
        lectures: '第 3–4 节 · 2024 & 2018 Cell Metab',
        topics: '小鼠肠道油/糖独立迷走神经专线 + 206 人真钱拍卖实验：为什么单看纯油算得准，一碰糖油组合热量表就当场宕机',
        status: '本帖已精讲（点击直达）',
        kind: 'live',
        href: '#block-1'
      },
      {
        chapter: '板块 3 · 油门刹车硬件分家',
        lectures: '第 5–6 节 · 2016 Berridge & Robinson',
        topics: '告别“多巴胺=快乐”的浅层说法：讲透袖珍享乐热点与庞大多巴胺驱使电路的剪刀差，为什么第 8 口已发腻、明天照样重启',
        status: '本帖已精讲（点击直达）',
        kind: 'live',
        href: '#block-2'
      },
      {
        chapter: '板块 4 · 零增重下的清淡消音',
        lectures: '第 7–8 节 · 2023 马普所 8 周人类 RCT',
        topics: '49 名正常体重成人连吃 8 周等热量布丁：体重血检纹丝未动，大脑奖赏反应已改写、清淡低脂食物被悄悄拧成静音',
        status: '本帖已精讲（点击直达）',
        kind: 'live',
        href: '#block-3'
      },
      {
        chapter: '板块 5 · 3 分钟纯中文五幕底稿',
        lectures: '第 9 节 · 先定汉语再转英语',
        topics: '把全篇浓缩成约 740 字纯中文口播骨架，逐幕核对 0% 劝说与听众反应；等你拍板汉语版过关，再精译为自然 TED 英语',
        status: '待你拍板（点击直达）',
        kind: 'done',
        href: '#block-4'
      }
    ];

    function isCurrentHref(row) {
      if (!row.matchFile) return false;
      var path = (window.location && window.location.pathname) || '';
      var file = path.split('/').pop() || '';
      if (!file && row.matchFile === 'index.html') return true;
      return file.toLowerCase() === row.matchFile.toLowerCase();
    }

    var modal = document.getElementById('xh-roadmap-modal');
    var lastTrigger = null;

    function buildModal() {
      if (modal) return modal;
      modal = document.createElement('div');
      modal.id = 'xh-roadmap-modal';
      modal.className = 'xh-rm-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '饮食与多巴胺自救全帖 5 大板块总图');
      modal.hidden = true;

      var rowsHtml = ROADMAP_ROWS.map(function (row) {
        var cur = isCurrentHref(row);
        var statusCls = 'xh-rm-status is-' + row.kind;
        var actionHtml = '<span class="xh-rm-dash">—</span>';
        if (row.href) {
          if (cur) {
            actionHtml = '<button type="button" class="xh-rm-go is-current" data-rm-close-cur>当前在读</button>';
          } else {
            actionHtml = '<a class="xh-rm-go" href="' + escapeHtml(row.href) + '">进入阅读</a>';
          }
        }
        return (
          '<tr class="xh-rm-row is-' + escapeHtml(row.kind) + (cur ? ' is-here' : '') + '">' +
            '<td class="xh-rm-col-ch"><b>' + escapeHtml(row.chapter) + '</b></td>' +
            '<td class="xh-rm-col-lec">' + escapeHtml(row.lectures) + '</td>' +
            '<td class="xh-rm-col-top">' + escapeHtml(row.topics) + '</td>' +
            '<td class="xh-rm-col-st"><span class="' + statusCls + '">' + escapeHtml(row.status) + '</span></td>' +
            '<td class="xh-rm-col-act">' + actionHtml + '</td>' +
          '</tr>'
        );
      }).join('');

      modal.innerHTML =
        '<div class="xh-rm-sheet">' +
          '<div class="xh-rm-bar">' +
            '<div class="xh-rm-bar-left">' +
              '<h2 class="xh-rm-title">学黑盒 · 期末演讲汉语精研 5 大板块总图</h2>' +
              '<div class="xh-rm-sub">先按《学黑盒》把汉语彻底讲明白、让逻辑和认知收获站得住，拍板后再精准转写自然 TED 英语</div>' +
            '</div>' +
            '<button type="button" class="xh-rm-close" id="xh-rm-close">返回 / 关闭 (Esc)</button>' +
          '</div>' +
          '<div class="xh-rm-body">' +
            '<div class="xh-rm-alert">' +
              '<div class="xh-rm-alert-hd">为什么要先把中文讲透、先不塞碎英文？</div>' +
              '<p>如果一篇演讲连<b>母语读起来都像零碎翻译或老生常谈</b>，翻成英文只会更空洞。先用这 5 个板块把考纲、4 支视频门道与 4 篇顶刊的真实因果链彻底吃透，敲定第 9 节 740 字中文底稿，下一步转英文、配试听音频、出 1 页 A4 大纲就会一气呵成。</p>' +
            '</div>' +
            '<div class="xh-rm-table-wrap">' +
              '<table class="xh-rm-table">' +
                '<thead>' +
                  '<tr>' +
                    '<th class="xh-rm-col-ch">板块</th>' +
                    '<th class="xh-rm-col-lec">对应章节</th>' +
                    '<th class="xh-rm-col-top">核心拆解内容</th>' +
                    '<th class="xh-rm-col-st">状态</th>' +
                    '<th class="xh-rm-col-act">直达</th>' +
                  '</tr>' +
                '</thead>' +
                '<tbody>' + rowsHtml + '</tbody>' +
              '</table>' +
            '</div>' +
          '</div>' +
        '</div>';

      document.body.appendChild(modal);

      var closeBtn = modal.querySelector('#xh-rm-close');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      modal.querySelectorAll('[data-rm-close-cur], a.xh-rm-go').forEach(function (btn) {
        btn.addEventListener('click', closeModal);
      });
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
      return modal;
    }

    function openModal(trigger) {
      buildModal();
      lastTrigger = trigger || null;
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
      document.body.style.overflow = 'hidden';
      var closeBtn = modal.querySelector('#xh-rm-close');
      if (closeBtn) closeBtn.focus();
    }

    function closeModal() {
      if (!modal) return;
      modal.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(function () {
        if (modal && !modal.classList.contains('is-open')) modal.hidden = true;
      }, 170);
      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        lastTrigger.focus();
        lastTrigger = null;
      }
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && modal.classList.contains('is-open')) {
        closeModal();
      }
    });

    return openModal;
  }

  /* ---------- 12. 统一启动入口 ---------- */
  function boot() {
    var state = loadState();
    initMath();
    var commentApi = initCommentsAndBottomBar(state);
    var openNoteModal = initNoteModal(function (text, tag) {
      return commentApi.publishMainComment(text, tag);
    });
    var openRoadmapModal = initRoadmapModal();
    initNavAndSubbar(state, openNoteModal, openRoadmapModal);
    initScrollAndProgress();
    initRefModal();
    initAuxControls();
    initTiangongOrg();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
