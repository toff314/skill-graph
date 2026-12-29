/**
 * Keep Debug - BOSS直聘防关闭 / 反反调试
 *
 * 背景（逆向自 www.zhipin.com main.js）：
 *   main.js 里内置了一套 devtools-detector：
 *     - 每 500ms 跑一圈检查（RegToString / DefineId / DateToString / FuncToString / Der / Performance / DLB）
 *     - 一旦检测到 DevTools 打开，调用 onDevToolOpen -> Bm():
 *          window.opener = null
 *          window.open('', '_self')
 *          window.close()
 *          window.history.back()
 *          setTimeout(function () {
 *              document.body.innerHTML = '';
 *              window.location.href = '';
 *              // 再塞一段 style：随机 html/body/app { filter: blur(20px) | display:none | visibility:hidden | opacity:0 }
 *          }, 100);
 *     - 结果就是页面被关闭 / 回退到上一页（看起来像“一直在重刷”）/ 被清空、糊掉。
 *
 * 本脚本做的事：
 *   1. 拦掉关闭、回退、自开窗口（window.open / window.close / history.back|go|forward）
 *   2. 拦掉 100ms 后那段“清空 + location.href='' + 加模糊样式”的自毁回调
 *   3. 阻止清空 body/documentElement.innerHTML
 *   4. 过滤 devtools-detector 塞给 console 的“探针参数”，让检测本身不触发
 *      （普通 console.log 不受影响，控制台照常可用）
 *   5. 放行 F12 / Ctrl+Shift+I / Ctrl+Shift+J / Ctrl+U / Ctrl+S 快捷键
 *
 * 注入方式：manifest content_scripts，world: MAIN，document_start，all_frames
 * （必须注入 about:srcdoc iframe，因为站点的 console 探针用的是 iframe 里的原生 console）
 */
(function () {
  "use strict";

  if (window.__KEEP_DEBUG__) return;
  try { window.__KEEP_DEBUG__ = true; } catch (e) { return; }

  function log() {
    try {
      var args = ["[KeepDebug]"];
      for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
      console.info.apply(console, args);
    } catch (e) {}
  }

  // 提前拿住原生 Function.prototype.toString：有些站点的 polyfill 会中途改写它（实测 BOSS 的 zpAegis 会把它写成假 native）
  var _fnToString = Function.prototype.toString;

  // 把被改写的函数伪装成原生函数，避免被简单的 toString 检测识破
  function fakeNative(fn, name) {
    try {
      Object.defineProperty(fn, "toString", {
        configurable: true,
        value: function () { return "function " + name + "() { [native code] }"; }
      });
    } catch (e) {}
    return fn;
  }

  // 兜底：一旦真的发生拦截（说明对面已经动手了），才挂上 beforeunload，
  // 万一还有漏网的 location.href='' / reload，Chrome 会弹“离开网站？”确认框，点取消即可。
  var beforeUnloadArmed = false;
  function armBeforeUnload() {
    if (beforeUnloadArmed) return;
    beforeUnloadArmed = true;
    try {
      window.addEventListener("beforeunload", function (e) {
        e.preventDefault();
        e.returnValue = "";
        return "";
      });
    } catch (e) {}
  }

  // ---------------------------------------------------------------
  // 1. 阻止关闭 / 回退 / 自开窗口
  // ---------------------------------------------------------------
  try {
    var _open = window.open;
    window.open = fakeNative(function (url, target) {
      var t = String(target || "").toLowerCase();
      if (!url || t === "_self") {
        log("已拦截 window.open(" + JSON.stringify(url || "") + ", " + JSON.stringify(target || "") + ")");
        armBeforeUnload();
        return null;
      }
      return _open.apply(window, arguments);
    }, "open");
  } catch (e) {}

  try {
    window.close = fakeNative(function () {
      log("已拦截 window.close()");
      armBeforeUnload();
    }, "close");
  } catch (e) {}

  ["back", "go", "forward"].forEach(function (m) {
    try {
      var orig = History.prototype[m];
      History.prototype[m] = fakeNative(function () {
        log("已拦截 history." + m + "(" + Array.prototype.join.call(arguments, ",") + ")");
        armBeforeUnload();
      }, m);
    } catch (e) {}
  });

  // ---------------------------------------------------------------
  // 2. 拦截自毁 setTimeout / setInterval 回调（清空页面 + location.href='' + 模糊样式）
  // ---------------------------------------------------------------
  var DESTRUCTOR_RE = /blur\(20px\)|visibility:\s*hidden\s*!important|display:\s*none\s*!important|opacity:\s*0\s*!important/i;
  function isDestructor(fn) {
    if (typeof fn !== "function") return false;
    try { return DESTRUCTOR_RE.test(_fnToString.call(fn)); } catch (e) { return false; }
  }
  try {
    var _setTimeout = window.setTimeout;
    var _setInterval = window.setInterval;
    window.setTimeout = fakeNative(function (fn, delay) {
      if (isDestructor(fn)) {
        log("已拦截自毁 setTimeout（清空页面/改 location/模糊样式回调）");
        armBeforeUnload();
        return 0;
      }
      return _setTimeout.apply(window, arguments);
    }, "setTimeout");
    window.setInterval = fakeNative(function (fn, delay) {
      if (isDestructor(fn)) {
        log("已拦截自毁 setInterval");
        armBeforeUnload();
        return 0;
      }
      return _setInterval.apply(window, arguments);
    }, "setInterval");
  } catch (e) {}

  // ---------------------------------------------------------------
  // 3. 阻止清空 body / html
  // ---------------------------------------------------------------
  try {
    var desc = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
    if (desc && desc.set) {
      Object.defineProperty(Element.prototype, "innerHTML", {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (v) {
          if (v === "" && (this === document.body || this === document.documentElement)) {
            log("已拦截清空 " + (this === document.body ? "body" : "html") + ".innerHTML");
            armBeforeUnload();
            return;
          }
          desc.set.call(this, v);
        }
      });
    }
  } catch (e) {}

  // ---------------------------------------------------------------
  // 4. 过滤 devtools-detector 的 console 探针参数
  //    （探针形如：带自定义 toString 的 Date/函数、带 id getter 的 div、50×500 的大对象数组）
  // ---------------------------------------------------------------
  function isProbeArg(a) {
    try {
      if (a instanceof Date) {
        var d = Object.getOwnPropertyDescriptor(a, "toString");
        return !!(d && typeof d.value === "function");
      }
      if (typeof a === "function") {
        var f = Object.getOwnPropertyDescriptor(a, "toString");
        return !!(f && typeof f.value === "function");
      }
      if (a && a.nodeType === 1) {
        var idd = Object.getOwnPropertyDescriptor(a, "id");
        return !!(idd && idd.get);
      }
      if (Array.isArray(a) && a.length >= 10) {
        var o = a[0];
        return !!(o && typeof o === "object" && Object.keys(o).length >= 100);
      }
    } catch (e) {}
    return false;
  }

  function patchConsole(c) {
    if (!c || c.__KEEP_DEBUG_PATCHED__) return;
    try { c.__KEEP_DEBUG_PATCHED__ = true; } catch (e) {}
    ["log", "table", "debug", "info", "warn", "error"].forEach(function (m) {
      var orig = c[m];
      if (typeof orig !== "function") return;
      c[m] = function () {
        var args = Array.prototype.slice.call(arguments);
        var kept = [];
        for (var i = 0; i < args.length; i++) {
          if (!isProbeArg(args[i])) kept.push(args[i]);
        }
        if (kept.length === 0 && args.length > 0) return; // 全是探针参数 → 直接吞掉
        return orig.apply(c, kept);
      };
      fakeNative(c[m], m);
    });
  }
  try { patchConsole(window.console); } catch (e) {}

  // ---------------------------------------------------------------
  // 5. 放行 F12 / Ctrl+Shift+I(J) / Ctrl+U / Ctrl+S
  //    （站点在 window 上加了捕获阶段的 keydown 拦截）
  // ---------------------------------------------------------------
  try {
    window.addEventListener("keydown", function (e) {
      var k = e.keyCode || e.which || 0;
      var openKeys = k === 123 || (e.ctrlKey && e.shiftKey && (k === 73 || k === 74));
      var viewKeys = e.ctrlKey && (k === 85 || k === 83);
      if (openKeys || viewKeys) {
        e.stopImmediatePropagation();
      }
    }, true);
  } catch (e) {}

  // ---------------------------------------------------------------
  // 6. 伪装窗口外尺寸：破 outerWidth/outerHeight - innerWidth/innerHeight > 160 检测
  //    （Chrome 里 window.outerWidth / outerHeight 是 configurable 的 accessor，可以直接改）
  // ---------------------------------------------------------------
  try {
    Object.defineProperty(window, "outerWidth", {
      configurable: true, enumerable: true,
      get: function () { return window.innerWidth; }
    });
    Object.defineProperty(window, "outerHeight", {
      configurable: true, enumerable: true,
      get: function () { return window.innerHeight; }
    });
  } catch (e) {}

  // ---------------------------------------------------------------
  // 7. 中和 debugger 语句：反调试常用 setInterval(function(){debugger}, n) / new Function('debugger') 卡死 DevTools
  // ---------------------------------------------------------------
  function containsDebugger(fn) {
    if (typeof fn !== "function") return false;
    try { return /\bdebugger\b/.test(_fnToString.call(fn)); } catch (e) { return false; }
  }
  function stripDebugger(code) {
    return code.replace(/\bdebugger\b/g, ";0;");
  }

  // 7.1 setTimeout / setInterval：回调源码里带 debugger 的直接不调度（回调本身往往就是反调试循环）
  try {
    var _setTimeout2 = window.setTimeout;
    var _setInterval2 = window.setInterval;
    window.setTimeout = fakeNative(function (fn) {
      if (containsDebugger(fn)) { log("已拦截含 debugger 的 setTimeout 回调"); return 0; }
      if (typeof fn === "string" && /\bdebugger\b/.test(fn)) {
        var a = Array.prototype.slice.call(arguments); a[0] = stripDebugger(fn);
        return _setTimeout2.apply(window, a);
      }
      return _setTimeout2.apply(window, arguments);
    }, "setTimeout");
    window.setInterval = fakeNative(function (fn, delay) {
      if (containsDebugger(fn)) { log("已拦截含 debugger 的 setInterval 回调"); return 0; }
      if (typeof fn === "string" && /\bdebugger\b/.test(fn)) {
        var a = Array.prototype.slice.call(arguments); a[0] = stripDebugger(fn);
        return _setInterval2.apply(window, a);
      }
      return _setInterval2.apply(window, arguments);
    }, "setInterval");
  } catch (e) {}

  // 7.2 requestAnimationFrame 里带 debugger 的回调同样跳过
  try {
    var _raf2 = window.requestAnimationFrame;
    if (typeof _raf2 === "function") {
      window.requestAnimationFrame = fakeNative(function (cb) {
        if (containsDebugger(cb)) { log("已拦截含 debugger 的 requestAnimationFrame 回调"); return 0; }
        return _raf2.apply(window, arguments);
      }, "requestAnimationFrame");
    }
  } catch (e) {}

  // 7.3 new Function('...debugger...') / Function('...') → 源码里的 debugger 换成 ;0;
  try {
    var _Function2 = window.Function;
    var _FunctionProto = Function.prototype;
    // 注意：这里不用 fakeNative（不给 window.Function 挂假 toString）——实测给 Function 挂假 toString 会触发
    // BOSS 的 zpAegis polyfill 把 Function.prototype.toString 改写成假 native，反而搞死我们自己的 toString 检查。
    window.Function = (function () {
      var a = Array.prototype.slice.call(arguments);
      var last = a.length - 1;
      if (last >= 0 && typeof a[last] === "string" && /\bdebugger\b/.test(a[last])) {
        log("已中和 Function 构造器里的 debugger 语句");
        a[last] = stripDebugger(a[last]);
      }
      return _Function2.apply(this, a);
    });
    try { window.Function.prototype = _FunctionProto; } catch (e) {}
    // 注意：不要改 Function.prototype.constructor——实测会让 BOSS 的 zpAegis polyfill 把
    // Function.prototype.toString 改成假的 native，反而导致我们自己的 toString 检查失效。
  } catch (e) {}

  log("已启用（" + (window === window.top ? "top" : "iframe") + "）");
})();
