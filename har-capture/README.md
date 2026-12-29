# har-capture

用 **CDP（puppeteer）** 抓 HAR 的小工具。

## 它是什么 / 不是什么

- **是**：自动抓 HAR 的工具。起一个有界面的 Chrome（puppeteer 控制），挂 CDP `Network` 域，把每个请求的 URL / method / 请求头 / POST body / 状态码 / 响应头 / 响应体全程记下来，结束时组装成 **HAR 1.2**（`{"log":{"version":"1.2","entries":[...]}}`）写盘。
- **代替的是**：DevTools 里“F12 → Network → 勾 Preserve log → 操作 → 右键 Export HAR”这套手工流程。**不用开 DevTools，不用点导出。**
- **不是**：不改系统代理、不需要装 CA 证书；它只记录它自己那个 Chrome 窗口里发生的事。
- **和 keep-debug 扩展的关系**：`keep-debug` 是装你日常 Chrome、用来还原 F12 / 防自毁的；har-capture 自己另起 Chrome（独立 profile），**没有**你日常 Chrome 的扩展和登录态——但它启动时会把 `../chrome-extensions/keep-debug/keep-debug.js` 注入页面，所以防自毁效果一样。**跑 har-capture 时扩展开不开都行。**

## 安装

```powershell
cd har-capture
npm i     # puppeteer-core
```

需要本机有 Chrome/Edge；找不到时设环境变量 `CHROME_PATH`。

## 用法

```powershell
# 1) 打开窗口，自己在窗口里操作页面；完成后回终端按 Ctrl+C → 自动写 capture-<时间>.har.json
node har-capture.js

# 2) 直接打开地址 + 30 秒后自动结束 + 指定输出文件
node har-capture.js --url https://www.zhipin.com/ --seconds 30 --out zhipin.har.json

# 3) 需要登录的站点：在弹出来的窗口里登录一次，登录态会存在 profile 里（默认 ~/.har-capture-profile）
node har-capture.js --profile D:\my-profile

# 4) 大响应 / SSE（豆包那种几百 MB 的 HAR）——
node har-capture.js --max-body 256                 # 单响应体最多 256KB（默认 512KB），超了不拉 body，只写占位 + _truncated:true
node har-capture.js --no-body                      # 完全不要响应体（像 Export HAR sanitized）
node har-capture.js --include "chat/completion"    # 只录 URL 匹配该正则的请求
node har-capture.js --exclude "log|metric|sentry"  # 跳过噪音
```

### 参数

| 参数 | 说明 |
|---|---|
| `--url <url>` | 打开后直接跳这个地址 |
| `--out <file>` | 输出 HAR 路径（默认 `./capture-<时间>.har.json`） |
| `--seconds N` | N 秒后自动结束（不传就等你 Ctrl+C） |
| `--profile <dir>` | Chrome profile 目录（默认 `~/.har-capture-profile`，可保留登录态） |
| `--max-body N` | 单个响应体上限，单位 KB（默认 512）；超了只写占位 |
| `--no-body` | 不存响应体 |
| `--include <regex>` | 只录 URL 匹配该正则的请求 |
| `--exclude <regex>` | 跳过 URL 匹配该正则的请求 |

## 输出

- `*.har.json`，标准 HAR 1.2，能直接喂给 DevTools / HAR 分析脚本
- `entry.request._postData`：POST body
- `entry.response.content.text`：响应体（大响应被截断时带 `_truncated: true`；跳过时为占位文字）

## 提示

- 结束方式：Ctrl+C，或 `--seconds` 到时自动结束；结束时终端会打印输出文件路径和请求条数
- SSE 流式的请求：`loadingFinished` 之前拿不到 body；大流量记得用 `--max-body` / `--include` 限制
- 要“边调边看”还是用日常 Chrome + keep-debug 扩展 + DevTools；har-capture 主打自动抓、随时落盘、绕检测
