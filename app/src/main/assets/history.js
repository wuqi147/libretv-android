/*
 * 原生「观看历史」页的数据层：直接读上游的 IndexedDB（库名 libretv，表 history）。
 * 字段与上游写入时一致：
 *   {id:"<sourceKey>_<vodId>", sourceKey, sourceUrl, vodId, title, pic,
 *    episodeIndex, totalEpisodes, playbackPosition, duration, timestamp}
 * sourceUrl 缺失时，用 localStorage 里 customAPIs 的 key->url 补齐。
 * 返回 Promise<JSON 字符串>，同时若有原生桥也会主动回写 onHistory。
 */
(function () {
  if (window.LtvHistory) return;

  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('libretv');
      req.onupgradeneeded = function () {
        try {
          var db = req.result;
          if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('progress')) db.createObjectStore('progress', { keyPath: 'key' });
        } catch (e) { }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('打开历史数据库失败')); };
    });
  }

  function requestToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('数据库请求失败')); };
    });
  }

  function sourceMap() {
    var map = {};
    try {
      var s = JSON.parse(localStorage.getItem('libretv-settings') || 'null');
      var arr = s && s.state && Array.isArray(s.state.customAPIs) ? s.state.customAPIs : [];
      arr.forEach(function (x) { if (x && x.key && x.url) map[x.key] = String(x.url); });
    } catch (e) { }
    return map;
  }

  function send(json) {
    try {
      if (window.LtvBridge && typeof window.LtvBridge.onHistory === 'function') {
        window.LtvBridge.onHistory(json);
      }
    } catch (e) { }
    return json;
  }

  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : d;
  }

  window.LtvHistory = {
    list: function () {
      var p = openDb().then(function (db) {
        if (!db.objectStoreNames.contains('history')) {
          db.close();
          return { ok: true, items: [] };
        }
        var tx = db.transaction('history', 'readonly');
        return requestToPromise(tx.objectStore('history').getAll()).then(function (rows) {
          db.close();
          var map = sourceMap();
          var items = (rows || []).map(function (r) {
            return {
              id: String(r.id || ''),
              sourceKey: String(r.sourceKey || ''),
              sourceUrl: String(r.sourceUrl || map[r.sourceKey] || ''),
              vodId: String(r.vodId || ''),
              title: String(r.title || '未知视频'),
              pic: String(r.pic || ''),
              episodeIndex: Math.max(0, Math.floor(num(r.episodeIndex, 0))),
              totalEpisodes: Math.max(0, Math.floor(num(r.totalEpisodes, 0))),
              playbackPosition: Math.max(0, num(r.playbackPosition, 0)),
              duration: Math.max(0, num(r.duration, 0)),
              timestamp: Math.floor(num(r.timestamp, 0))
            };
          });
          items.sort(function (a, b) { return b.timestamp - a.timestamp; });
          return { ok: true, items: items.slice(0, 100) };
        });
      }).catch(function (e) {
        return { ok: false, error: String(e && e.message ? e.message : e), items: [] };
      });
      return p.then(function (o) { return send(JSON.stringify(o)); });
    },

    remove: function (id) {
      var p = openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction('history', 'readwrite');
          tx.objectStore('history').delete(String(id));
          tx.oncomplete = function () { db.close(); resolve({ ok: true }); };
          tx.onerror = function () { db.close(); reject(tx.error); };
        });
      }).catch(function (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      });
      return p.then(function (o) {
        var j = JSON.stringify(o);
        try {
          if (window.LtvBridge && typeof window.LtvBridge.onHistoryChanged === 'function') {
            window.LtvBridge.onHistoryChanged(j);
          }
        } catch (e) { }
        return j;
      });
    },

    clear: function () {
      var p = openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var names = [];
          if (db.objectStoreNames.contains('history')) names.push('history');
          if (db.objectStoreNames.contains('progress')) names.push('progress');
          if (!names.length) { db.close(); resolve({ ok: true }); return; }
          var tx = db.transaction(names, 'readwrite');
          names.forEach(function (n) { tx.objectStore(n).clear(); });
          tx.oncomplete = function () { db.close(); resolve({ ok: true }); };
          tx.onerror = function () { db.close(); reject(tx.error); };
        });
      }).catch(function (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      });
      return p.then(function (o) {
        var j = JSON.stringify(o);
        try {
          if (window.LtvBridge && typeof window.LtvBridge.onHistoryChanged === 'function') {
            window.LtvBridge.onHistoryChanged(j);
          }
        } catch (e) { }
        return j;
      });
    }
  };
})();
