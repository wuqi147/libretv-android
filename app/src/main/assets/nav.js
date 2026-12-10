/*
 * 底部导航（搜索 / 直播 / 历史）与播放页「切换片源」的网页侧动作。
 * 只做「找到页面现有按钮并点它」，不改上游代码，版本变化时失败也不影响核心功能。
 */
(function () {
  if (window.LtvNav) return;

  function visible(el) {
    try { return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
    catch (e) { return false; }
  }

  function clickByText(kw) {
    var els = document.querySelectorAll('button,a,[role="button"]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!visible(el)) continue;
      /* 图标按钮没有可见文字，要同时看 aria-label / title（如「观看历史」是只有图标的按钮） */
      var t = (el.textContent || '') + ' '
          + (el.getAttribute('aria-label') || '') + ' '
          + (el.getAttribute('title') || '');
      t = t.replace(/\s+/g, '');
      if (t.indexOf(kw) >= 0) {
        try { el.click(); return true; } catch (e) { }
      }
    }
    return false;
  }

  function searchInput() {
    return document.querySelector('input[placeholder*="搜索"]')
        || document.querySelector('input[placeholder*="影片"]')
        || document.querySelector('input[aria-label*="搜索"]')
        || document.querySelector('input[role="combobox"]')
        || document.querySelector('input[type="search"]');
  }

  window.LtvNav = {
    focusSearch: function () {
      var i = searchInput();
      if (!i) return 'no';
      try { i.focus(); i.click(); } catch (e) { }
      return 'ok';
    },
    openHistory: function () { return clickByText('观看历史') ? 'ok' : 'no'; },
    openSwitchSource: function () { return clickByText('切换资源') ? 'ok' : 'no'; },
    openSettings: function () { return clickByText('设置') ? 'ok' : 'no'; },
    state: function () {
      return JSON.stringify({
        url: location.href,
        hasSearch: !!searchInput(),
        hasHistory: !!document.querySelector('[aria-label*="观看历史"]')
      });
    }
  };

  /* 原生导航用 ?focus=search / ?history=1 让首页自动完成动作；每次 URL 只执行一次 */
  try {
    var q = location.search || '';
    if (q.indexOf('focus=search') >= 0 || q.indexOf('history=1') >= 0) {
      var k = 'ltv-nav-auto:' + location.pathname + location.search;
      if (!sessionStorage.getItem(k)) {
        sessionStorage.setItem(k, '1');
        setTimeout(function () {
          if (q.indexOf('focus=search') >= 0) window.LtvNav.focusSearch();
          else window.LtvNav.openHistory();
        }, 900);
      }
    }
  } catch (e) { }
})();
