/*
 * 原生「源管理」的网页侧数据层。
 *
 * 上游把点播源保存在 localStorage 的 libretv-settings 快照里（zustand persist），
 * 结构：{state:{customAPIs:[{key,name,url,detail,isAdult}], selectedKeys:[...], ...}, version}
 * 这里直接读写这份快照，并且派发 StorageEvent —— 上游 store 监听该事件后会
 * rehydrate，界面立即刷新，不需要整页 reload。
 *
 * 所有函数都尽量返回 JSON 字符串，方便 Android evaluateJavascript 直接解析。
 */
(function () {
  if (window.LtvSources) return;
  var KEY = 'libretv-settings';

  function snapshot() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    if (!s.state || typeof s.state !== 'object') s.state = {};
    if (!Array.isArray(s.state.customAPIs)) s.state.customAPIs = [];
    if (!Array.isArray(s.state.selectedKeys)) s.state.selectedKeys = [];
    if (!s.version) s.version = 8;
    return s;
  }

  function persist(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
    try {
      window.dispatchEvent(new StorageEvent('storage', {
        key: KEY, storageArea: localStorage, url: location.href
      }));
    } catch (e) { }
  }

  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function normUrl(u) {
    u = (u || '').trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(u) ? u : '';
  }

  function defaultName(u) {
    try { return new URL(u).hostname; } catch (e) { return u; }
  }

  function buildKey(s, name, url, keep) {
    if (keep) return keep;
    var base = 'custom_' + hash(name + '|' + url);
    var key = base, n = 2;
    var used = {};
    (s.state.customAPIs || []).forEach(function (x) { if (x && x.key) used[x.key] = 1; });
    while (used[key]) key = base + '_' + (n++);
    return key;
  }

  function listObj() {
    var s = snapshot(), st = s.state;
    var sel = {};
    (st.selectedKeys || []).forEach(function (k) { sel[k] = 1; });
    var out = (st.customAPIs || []).map(function (x) {
      return {
        key: String(x.key || ''),
        name: String(x.name || defaultName(x.url || '')),
        url: String(x.url || ''),
        detail: String(x.detail || ''),
        isAdult: x.isAdult === true,
        enabled: !!sel[x.key]
      };
    });
    return out;
  }

  function listJson() {
    var arr = listObj();
    var enabled = 0;
    arr.forEach(function (x) { if (x.enabled) enabled++; });
    return JSON.stringify({ sources: arr, total: arr.length, enabled: enabled });
  }

  function find(s, key) {
    var arr = s.state.customAPIs || [];
    for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].key === key) return i;
    return -1;
  }

  window.LtvSources = {
    /** {"sources":[{key,name,url,detail,isAdult,enabled}],"total":N,"enabled":M} */
    list: function () { return listJson(); },

    add: function (name, url, detail, isAdult) {
      var u = normUrl(url);
      if (!u) return JSON.stringify({ error: '地址需以 http:// 或 https:// 开头' });
      var s = snapshot();
      var n = (name || '').trim() || defaultName(u);
      var d = (detail || '').trim();
      var key = buildKey(s, n, u, '');
      var item = { key: key, name: n, url: u, isAdult: isAdult === true };
      if (d) item.detail = d;
      s.state.customAPIs.push(item);
      if (s.state.selectedKeys.indexOf(key) < 0) s.state.selectedKeys.push(key);
      persist(s);
      return listJson();
    },

    update: function (key, name, url, detail, isAdult) {
      var u = normUrl(url);
      if (!u) return JSON.stringify({ error: '地址需以 http:// 或 https:// 开头' });
      var s = snapshot();
      var i = find(s, key);
      if (i < 0) return JSON.stringify({ error: '源不存在，可能已被删除' });
      var item = s.state.customAPIs[i];
      item.name = (name || '').trim() || defaultName(u);
      item.url = u;
      var d = (detail || '').trim();
      if (d) item.detail = d; else delete item.detail;
      item.isAdult = isAdult === true;
      persist(s);
      return listJson();
    },

    remove: function (key) {
      var s = snapshot();
      s.state.customAPIs = (s.state.customAPIs || []).filter(function (x) {
        return !x || x.key !== key;
      });
      s.state.selectedKeys = (s.state.selectedKeys || []).filter(function (k) { return k !== key; });
      persist(s);
      return listJson();
    },

    toggle: function (key, on) {
      var s = snapshot();
      var sel = s.state.selectedKeys || [];
      var idx = sel.indexOf(key);
      if (on && idx < 0) sel.push(key);
      else if (!on && idx >= 0) sel.splice(idx, 1);
      s.state.selectedKeys = sel;
      persist(s);
      return listJson();
    },

    /** 单个源测活：调用上游 /api/source/test（同源，自动带 Cookie）。 */
    test: function (url) {
      var u = normUrl(url);
      if (!u) return Promise.resolve(JSON.stringify({ ok: false, error: '地址无效' }));
      return fetch('/api/source/test', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: u })
      }).then(function (r) {
        if (r.status === 401) return { ok: false, error: '未登录' };
        return r.json();
      }).then(function (j) {
        return JSON.stringify(j || { ok: false, error: '空响应' });
      }).catch(function (e) {
        return JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) });
      });
    },

    /** 订阅拉取走服务端 /api/source-list，避免手机直连 raw.githubusercontent 超时。 */
    fetchSubscription: function (url) {
      return fetch('/api/source-list?url=' + encodeURIComponent(url), {
        credentials: 'same-origin'
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        return JSON.stringify({ ok: true, data: j });
      }).catch(function (e) {
        return JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) });
      });
    }
  };
})();
