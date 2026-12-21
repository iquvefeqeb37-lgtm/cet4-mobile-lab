/* 术语一键行内唤醒引擎 (v3_recall.js) — 点击文中任意带青色虚底线的概念胶囊，当场在段落下方展开纯白无框小条 */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function boot() {
    var db = window.PREV_RECALL_DB || {};
    document.addEventListener('click', function (e) {
      var closeBtn = e.target.closest('.rc-drawer-close');
      if (closeBtn) {
        var box = closeBtn.closest('.rc-drawer');
        if (box) {
          var prevKey = box.getAttribute('data-rc-for');
          box.remove();
          document.querySelectorAll('.rc-chip.is-open[data-rc="' + prevKey + '"]').forEach(function (c) {
            c.classList.remove('is-open');
          });
        }
        return;
      }
      var chip = e.target.closest('.rc-chip');
      if (!chip) return;
      e.preventDefault();
      var key = chip.getAttribute('data-rc');
      var item = db[key];
      if (!item) return;

      var host = chip.closest('p, li, td, .xh-step, .xh-prob-body, .xh-recap, .xh-causal') || chip.parentElement;
      if (!host || !host.parentNode) return;

      var next = host.nextElementSibling;
      if (next && next.classList.contains('rc-drawer') && next.getAttribute('data-rc-for') === key) {
        next.remove();
        chip.classList.remove('is-open');
        return;
      }
      if (next && next.classList.contains('rc-drawer')) next.remove();
      document.querySelectorAll('.rc-chip.is-open').forEach(function (c) { c.classList.remove('is-open'); });
      chip.classList.add('is-open');

      var drawer = document.createElement('div');
      drawer.className = 'rc-drawer';
      drawer.setAttribute('data-rc-for', key);
      drawer.innerHTML =
        '<div class="rc-drawer-hd">' +
          '<div class="rc-drawer-title">↺ 2 秒概念速解：' + esc(item.title) + '</div>' +
          '<button type="button" class="rc-drawer-close" aria-label="收起">收起 ×</button>' +
        '</div>' +
        '<div style="color:#24292F;line-height:1.7;">' + esc(item.body) + '</div>';
      host.parentNode.insertBefore(drawer, host.nextSibling);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
