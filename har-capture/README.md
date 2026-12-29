# har-capture

用 CDP（puppeteer）抓 HAR 的小工具：**不依赖 DevTools 界面**，站点拦 F12 / 检测 DevTools 都不影响；自动注入 `../chrome-extensions/keep-debug/keep-debug.js`。

## 用法

```powershell
node har-capture.js                                       # 打开窗口操作页面；Ctrl+C 结束并写 HAR
node har-capture.js --url https://www.zhipin.com/ --seconds 30 --out zhipin.har.json
node har-capture.js --profile D:\my-profile               # 指定 Chrome profile（可保留登录态，默认 ~/.har-capture-profile）

# 体积控制（豆包这类 SSE/大响应很容易把 HAR 撑到几百 MB）
node har-capture.js --max-body 256        # 单响应体最多 256KB（默认 512KB），超了只写占位 + _truncated:true
node har-capture.js --no-body             # 完全不要 body（类似 DevTools 的 Export HAR sanitized）
node har-capture.js --include "chat/completion"   # 只录 URL 匹配该正则的请求
node har-capture.js --exclude "log|metric|sentry" # 跳过噪音
```

依赖：`puppeteer-core`（全局或本目录 `npm i` 均可），本机 Chrome/Edge。
