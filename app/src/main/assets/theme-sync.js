/*
 * 让 LibreTV 网页跟随设备明暗（MainActivity 在 onPageStarted 尽早注入，
 * onPageFinished 再注入一次兜底；幂等）。
 *
 * 上游主题逻辑（libretv-theme）：
 *  - 未设置（localStorage 无 libretv-theme）时默认按「深色」渲染，
 *    不管设备处于浅色——这是「部分页面不跟随设备变化」的原因之一；
 *  - 选「跟随系统」(system) 后才会监听 prefers-color-scheme 并切换 .dark。
 * 这里只处理未设置的情况：补写为 system 并立即按系统偏好切换 <html> 的
 * .dark 类，与上游自己的监听共存。用户在网页主题按钮里明确选过的
 * 深色/浅色一律尊重，绝不覆盖。
 */
(function () {
  try {
    var KEY = 'libretv-theme';
    var mq = null;
    try { mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)'); } catch (e) { mq = null; }

    function stored() {
      try { return localStorage.getItem(KEY); } catch (e) { return null; }
    }

    function systemDark() {
      try {
        if (mq) return !!mq.matches;
        return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      } catch (e) { return false; }
    }

    /* 把当前偏好回写原生：底栏等原生界面据此与网页保持同一套明暗，
       而不是只跟系统（网页明确选深/浅时系统口径会与网页打架）。 */
    function report() {
      try {
        var b = window.LtvBridge;
        if (b && typeof b.onTheme === 'function') {
          var root = document.documentElement;
          var dark = !!(root && root.classList && root.classList.contains('dark'));
          b.onTheme(dark, stored() || 'system');
        }
      } catch (e) { }
    }

    function apply() {
      var v = stored();
      if (v === null || v === undefined || v === '') {
        try { localStorage.setItem(KEY, 'system'); } catch (e) { }
        v = 'system';
      }
      if (v === 'system') {
        var root = document.documentElement;
        if (root && root.classList) root.classList.toggle('dark', systemDark());
      }
      /* 明确选过的深色/浅色：上游 React 已按其状态切换 .dark，这里不碰。 */
      report();
    }

    window.__ltvThemeSync = apply;
    apply();

    if (!window.__ltvThemeSyncInstalled) {
      window.__ltvThemeSyncInstalled = true;
      if (mq) {
        var onChange = function () { apply(); };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
      }
      /* 用户点网页主题按钮时 React 会切换 <html class>：监听到即回写原生，
         这样底栏立刻跟着网页的深/浅走，无需等下一次系统变化或页面加载。 */
      try {
        if (window.MutationObserver && document.documentElement) {
          new window.MutationObserver(function () { report(); })
            .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        }
      } catch (e) { }
    }
  } catch (e) { /* 主题同步失败不影响页面功能 */ }
})();
