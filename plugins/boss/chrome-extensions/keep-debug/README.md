# Keep Debug — 反反调试扩展（防 F12 被拦 / 防 DevTools 打开后页面被关闭）

## 站点是怎么“把 F12 关掉”的

以 `www.zhipin.com` 的 `main.js` 为例，两层：

**1. 快捷键层：keydown 捕获 + preventDefault**

```js
function Ef(n) {
  n.addEventListener("keydown", function (e) {
    var t = e.keyCode || e.which;
    if (123 === t                                   // F12
      || (e.ctrlKey && e.shiftKey && (73 === t || 74 === t))  // Ctrl+Shift+I / J
      || (e.ctrlKey && (83 === t || 85 === t))      // Ctrl+S / Ctrl+U
    ) { e.returnValue = false; e.preventDefault(); return false; }
  }, true);   // capture 阶段，且在 window 上
}
Ef(window);   // 还会对 window.parent / window.top 调一遍（iframe 也拦）
```

`preventDefault()` 把浏览器默认动作（打开开发者工具 / 查看源码）干掉了，所以按 F12 没反应。注意这只是拦住“快捷键”，从菜单打开 DevTools 仍然能开。

**2. DevTools 检测层：一旦打开了就自毁**

main.js 里带了一套 devtools-detector（RegToString / DefineId / DateToString / FuncToString / Der / Performance / DLB），检测到 DevTools 打开后 `onDevToolOpen` → `Bm()`：

```js
window.opener = null;
window.open('', '_self');
window.close();                 // 关标签页
window.history.back();          // 或退回上一页（看起来像一直重刷）
setTimeout(function () {
  document.body.innerHTML = '';
  window.location.href = '';    // 当前地址重新加载
  // 再随机塞一条 style：html/body/app { filter: blur(20px) | display:none | visibility:hidden | opacity:0 }
}, 100);
```

## 本扩展做了什么

manifest v3，`content_scripts` 匹配 `http://*/*` 和 `https://*/*`（v1.1.0 起全站生效），`world: MAIN`、`document_start`、`all_frames`（含 srcdoc iframe）。

1. **还原被劫持的快捷键**：在 document_start 先注册 window 的 capture keydown，对 F12 / Ctrl+Shift+I / J / Ctrl+U / S 调 `stopImmediatePropagation()`，站点后面注册的拦截器就收不到事件，浏览器默认动作恢复
2. 拦截 `window.open('', '_self')`、`window.close()`、`history.back()/go()/forward()`
3. 拦截源码含 `blur(20px)` / `display:none !important` / `visibility:hidden` 的自毁 setTimeout/setInterval 回调（含 srcdoc iframe 里拿到的原生 setTimeout）
4. 阻止 `document.body.innerHTML = ''` / `documentElement.innerHTML = ''`
5. 过滤 devtools-detector 塞进 console 的探针参数（自定义 toString 的 Date/函数、带 id getter 的 div、50×500 大对象数组），让检测本身不触发；你自己的 console.log 照常输出
6. 兜底：真发生拦截时才挂 beforeunload，漏网的 `location.href=''` 会弹“离开网站？”确认框，点取消即可
7. （v1.2.0）**伪装窗口外尺寸**：`Object.defineProperty(window,'outerWidth'/'outerHeight')` 返回 `innerWidth/innerHeight`，破 `outerWidth - innerWidth > 160` 这类 DevTools 检测
8. （v1.2.0）**中和 debugger 死循环**：`setTimeout/setInterval/requestAnimationFrame` 回调源码含 `debugger` 的直接不调度；`new Function('...debugger...')` / `Function('...')` 的源码把 `debugger` 换成 `;0;`

> 踩坑记录：不要给 `window.Function` 挂假 toString、也不要改 `Function.prototype.constructor` —— BOSS 的 zpAegis polyfill 会因此把 `Function.prototype.toString` 改写成假 native，反而让我们的 toString 检查失效（会导致自毁回调拦不住）。脚本里已提前拿住原生 `Function.prototype.toString` 并在 7.3 不用 fakeNative。

## 安装

1. Chrome 地址栏打开 `chrome://extensions`，右上角打开「开发者模式」
2. 点「加载已解压的扩展程序」，选目录：`C:\path\to\chrome-extensions\keep-debug`
3. 以后改了脚本，在扩展卡片上点「重新加载」即可
4. 如果某个网站的正常功能被它影响（比如拦截了站点自己的 window.close / history.back），在 `chrome://extensions` 里把本扩展关掉即可

## 验证记录（Chrome 159 + puppeteer，2026-12-28）

- 不注入 keep-debug：站点 keydown 拦截器让 F12 / Ctrl+Shift+I / Ctrl+U 的 `defaultPrevented=true`（被拦）
- 注入 keep-debug：同样按键 `defaultPrevented=false`（放行）——用同款“window 捕获阶段 preventDefault”的合成页面验证
- zhipin 首页不注入：约 5 秒后被 `Bm()` 导航到 `about:blank`；注入后 30 秒 `href`、`body.innerHTML` 不变
- 手动模拟 `Bm()` 序列：`window.open("","_self")`、`window.close()`、`history.back()`、自毁 setTimeout、`body.innerHTML=''` 全部被拦截并打 `[KeepDebug]` 日志

## 旧扩展

旧的 Anti DevTools Detection（ppojmcakdfchcnpdemaakpdeepgdpiij）已卸载：删除了 `HKCU\Software\Google\Chrome\Extensions\ppojmcakdfchcnpdemaakpdeepgdpiij`，Chrome 已移除其目录与配置记录。
