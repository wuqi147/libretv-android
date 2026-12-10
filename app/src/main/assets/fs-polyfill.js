/*
 * File System Access 保存选择器补丁（MainActivity 在 onPageStarted /
 * onPageFinished 注入，幂等）。
 *
 * 上游下载流程：点「下载本集」先调 showSaveFilePicker() 申请落盘句柄，
 * 拿到 writer 后边下边写（磁盘直写）。Android WebView 的 Chromium 虽然
 * 暴露 window.showSaveFilePicker，但没有系统弹窗实现，一调用就以
 * AbortError 拒绝——上游把 AbortError 当「用户取消」处理，于是每次点击
 * 下载都只看到「已取消下载」。这里用原生 SAF 创建文档选择器把它顶掉：
 *   showSaveFilePicker() -> LtvBridge.fsSavePick(name, id) 拉起系统选择器
 *   handle.createWritable().getWriter().write(chunk) -> fsWrite(id, base64)
 *   writer.close()/abort() -> fsClose(id)/fsAbort(id)
 * 用户真在选择器里取消时以 AbortError 拒绝，语义与原生实现一致。
 * 仅当 App 桥存在时安装；纯浏览器环境不生效。
 */
(function () {
  try {
    var bridge = window.LtvBridge;
    if (!bridge || typeof bridge.fsSavePick !== 'function') return;
    if (window.__ltvFsInstalled) return;
    window.__ltvFsInstalled = true;

    var seq = 0;
    var pendingById = {};

    function b64(bytes) {
      var s = '';
      var CH = 0x8000;
      for (var i = 0; i < bytes.length; i += CH) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CH, bytes.length)));
      }
      return btoa(s);
    }

    function makeWriter(id) {
      var closed = false;
      return {
        write: function (chunk) {
          return Promise.resolve().then(function () {
            if (closed) throw new Error('writer closed');
            var bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
            if (!bridge.fsWrite(id, b64(bytes))) throw new Error('fs write failed');
          });
        },
        close: function () {
          closed = true;
          return Promise.resolve(!!bridge.fsClose(id));
        },
        abort: function () {
          closed = true;
          try { bridge.fsAbort(id); } catch (e) { }
          return Promise.resolve();
        }
      };
    }

    function makeHandle(id, name) {
      return {
        kind: 'file',
        name: name,
        createWritable: function () {
          return Promise.resolve({
            getWriter: function () { return makeWriter(id); }
          });
        }
      };
    }

    /* 原生选定文件并打开输出流后回调到这里（id 与 fsSavePick 时一致） */
    window.__ltvFsResolve = function (id) {
      var p = pendingById[id];
      if (!p) return;
      delete pendingById[id];
      p.resolve(makeHandle(id, p.name));
    };
    /* 原生选择器取消 / 打开失败时回调到这里 */
    window.__ltvFsReject = function (id, msg) {
      var p = pendingById[id];
      if (!p) return;
      delete pendingById[id];
      p.reject(new DOMException(msg || '用户取消了保存', 'AbortError'));
    };

    function showSaveFilePicker(opts) {
      opts = opts || {};
      var name = opts.suggestedName || 'download.mp4';
      var id = 'ltvfs' + (++seq) + '_' + Date.now().toString(36);
      return new Promise(function (resolve, reject) {
        pendingById[id] = { resolve: resolve, reject: reject, name: name };
        try {
          bridge.fsSavePick(name, id);
        } catch (e) {
          delete pendingById[id];
          reject(e);
        }
      });
    }

    /* 无条件覆盖（WebView 自带的那个一调用就 AbortError，必须顶掉） */
    try {
      Object.defineProperty(window, 'showSaveFilePicker', {
        value: showSaveFilePicker, writable: true, configurable: true
      });
    } catch (e) {
      try { window.showSaveFilePicker = showSaveFilePicker; } catch (e2) { }
    }
  } catch (e) { /* 补丁失败时上游走原有内存路径，不影响其它功能 */ }
})();
