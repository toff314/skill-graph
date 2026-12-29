# boss — BOSS 直聘招聘 JD 插件（jd · script · 通用）

> **扫码登录（系统内 · 仅 COE/管理员）**：职位与技能 → JD 洞察 → 「BOSS 扫码登录」→ 服务端用 Xvfb + Chrome 打开登录页 → 截图二维码 → 用 BOSS 直聘 App 扫码 → 自动拿 cookie 存全局 `store.data.bossSession`（BOSS 是招聘 JD 数据源，不是员工个人数据）
> - API：`POST /api/boss/qr`（出二维码 dataURL）、`GET /api/boss/qr/status`（轮询，成功后存 session）、`POST /api/boss/qr/cancel`（均需 `skill:write`）
> - 也可走**手机号 + 验证码**登录（JD 洞察 → 「BOSS 登录」→ 手机号验证码 tab）：`POST /api/boss/sms/send {phone}`（服务端填手机号→发送→用 **ttshitu 打码**解极验：滑块用 typeid 33 缺口识别 + 拟人拖动；点选用 typeid 27 坐标点选）→ `POST /api/boss/sms/verify {code}`
> - ttshitu 凭证：`~/.skillgraph/ttshitu.json` 或环境变量 `TTSHITU_USER/TTSHITU_PASS`（不进仓库）
> - 极验会随机出「点选」或「滑块」；失败就停，别连续重试（防风控）
> - 登录后可**直接拉 JD**：JD 洞察 → 输关键词 → 「拉取 JD」→ `POST /api/boss/jd/search`（用 `bossSession` 调 `search/joblist.json` + 前 10 条 `job/detail.json`）→ 入 `jds` → 「分析 JD」→「一键合入」；也可以离线用 `boss-cli --template` 导出 `boss-jobs.json` 再点「导入 JD」

> SkillGraph 插件目录 `plugins/boss/`：`plugin.json` 见同目录；归一化产物 `boss-jobs.json` 遵循 `boss-cli/schema/boss-jobs.schema.json`（`schemaVersion: "1.0"`）。
>
> 包含三块工具：BOSS直聘数据采集（boss-cli）+ 浏览器反反调试扩展（keep-debug）+ 抓 HAR（har-capture），2026-12。

三个东西，各管一段：

| 目录 | 是什么 | 解决什么 |
|---|---|---|
| [`boss-cli/`](./boss-cli/) | 命令行工具（Node） | 拿 BOSS直聘 的数据：登录态、推荐职位、搜索、职位详情、筛选条件、热词；支持直接吐归一化 JSON 模板给上游系统 |
| [`chrome-extensions/keep-debug/`](./chrome-extensions/keep-debug/) | Chrome 扩展（MV3，全站生效） | 反反调试：还原被站点劫持的 **F12 / Ctrl+Shift+I**，阻止站点检测到 DevTools 后 **关页 / 回退 / 清空 / 模糊**，过滤 console 探针，伪装窗口尺寸，中和 `debugger` 死循环 |
| [`har-capture/`](./har-capture/) | 抓 HAR 的小工具（Node + puppeteer/CDP） | **不靠 DevTools 界面**记录全部请求/响应，结束自动写 HAR 文件（不用手动点 Export HAR）；支持体积限制 / URL 过滤，专治大 HAR 和“一开 DevTools 就自毁”的站点 |

> **keep-debug 扩展和 har-capture 的关系**：不是二选一。
> - 扩展装在你的**日常 Chrome** 里 → 你可以在日常 Chrome 里按 F12、开 DevTools 调试 / 手动导出 HAR。
> - har-capture 会**另起一个 Chrome 窗口**（puppeteer 控制，独立 profile `~/.har-capture-profile`），不用开 DevTools、不用点导出，自动把接口流量写成 `.har.json`；它启动时会自动把 `keep-debug.js` 注入页面（防自毁效果一样），**所以跑 har-capture 时扩展开不开都行**。
> - 需要登录的站点：har-capture 的窗口是独立 profile，第一次要在它窗口里登录一次（之后记住）；带不过来你日常 Chrome 的登录态。

---

## 环境要求

- Node.js 16+（本机 v16.20 验证过）
- 本机有 Chrome（或 Edge）；找不到时设环境变量 `CHROME_PATH` 指定浏览器路径

依赖安装（各目录一次）：

```powershell
cd boss-cli            && npm i    # puppeteer-core
cd ../har-capture      && npm i    # puppeteer-core
```

---

## 一、chrome-extensions/keep-debug —— 反反调试扩展

**什么时候用**：遇到拦 F12 的站点（按 F12 没反应），或一开 DevTools 页面就关掉 / 刷新 / 变白 / 变模糊。

**安装**：

1. Chrome 地址栏打开 `chrome://extensions`
2. 打开右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选 `chrome-extensions/keep-debug/` 这个目录（里面有 `manifest.json`）
4. 列表出现 **Keep Debug - 反反调试（防 F12 拦截 / 防页面被关闭）** 即成功

**验证**：打开任意网页按 F12 能出 DevTools；控制台会打 `[KeepDebug] 已启用（top）`。

**它做了什么**（细节见 [`keep-debug/README.md`](./chrome-extensions/keep-debug/README.md)）：
- 在 document_start 抢先注册 window 捕获阶段的 keydown → 还原 F12 / Ctrl+Shift+I / J / Ctrl+U / S
- 拦 `window.open('','_self')`、`window.close()`、`history.back()/go()/forward()`
- 拦源码含 `blur(20px)` 等特征的自毁 setTimeout/setInterval 回调；防 `body.innerHTML=''`
- 过滤 devtools-detector 的 console 探针（普通 `console.log` 不受影响）
- `outerWidth/outerHeight` 伪装成 `innerWidth/innerHeight`（破窗口尺寸检测）
- `setTimeout/setInterval/rAF` 回调里带 `debugger` 的直接不调度；`new Function('...debugger...')` 源码把 debugger 换掉
- 真发生拦截才挂 beforeunload 兜底

---

## 二、har-capture —— 不靠 DevTools 抓 HAR

**什么时候用**：
- 站点拦 F12 / 开 DevTools 就自毁，抓不到 HAR
- 不想手动点「Export HAR」
- HAR 几百 MB（SSE 流 / 大响应，比如豆包）需要限制体积

**怎么用**（在 `har-capture/` 目录下，先 `npm i`）：

```powershell
# 1) 打开窗口，操作页面；回到终端按 Ctrl+C → 自动写 capture-<时间>.har.json
node har-capture.js

# 2) 直接打开地址 + 30 秒后自动结束 + 指定输出
node har-capture.js --url https://www.zhipin.com/ --seconds 30 --out zhipin.har.json

# 3) 只录某个接口 / 跳过埋点噪音
node har-capture.js --include "chat/completion"
node har-capture.js --exclude "log|metric|sentry|report"

# 4) 大响应控制（默认单响应体 512KB）
node har-capture.js --max-body 256     # 超了只写占位 + _truncated:true
node har-capture.js --no-body          # 完全不要响应体（像 Export HAR sanitized）

# 5) 指定 profile（默认 ~/.har-capture-profile；首次登录态会记住）
node har-capture.js --profile D:\my-profile
```

完整参数和原理见 [`har-capture/README.md`](./har-capture/README.md)。

**说明**：
- 它自己起 Chrome（puppeteer）、挂 CDP `Network` 域，把每个请求的 URL/method/请求头/POST body/状态码/响应头/响应体记下来，结束时组装成 HAR 1.2 文件。
- 不经过 DevTools UI，也不改系统代理（不需要装证书）。
- 自动注入 `../chrome-extensions/keep-debug/keep-debug.js`，所以“检测到自动化/DevTools 就自毁”的站点也照抓。

---

## 三、boss-cli —— BOSS直聘 数据 CLI

```powershell
cd boss-cli
npm i

# 登录（弹一个 Chrome 窗口，扫码/验证码登录后自动保存登录态到 ~/.boss-cli/session.json）
node boss-cli.js login

# 常用命令
node boss-cli.js status                             # 登录态是否有效
node boss-cli.js conditions                         # 推荐筛选条件（expectList 里拿 expectId）
node boss-cli.js jobs                               # 推荐职位
node boss-cli.js jobs --page 2 --json
node boss-cli.js search 安全架构师 --city 101010100   # 搜索
node boss-cli.js detail <securityId> --lid <lid>     # 职位详情
node boss-cli.js hotwords                            # 搜索热词
node boss-cli.js api /wapi/zpgeek/recommend/conditions.json   # 任意同站 GET

# 给上游系统用的归一化 JSON 模板（schema/boss-jobs.schema.json）
node boss-cli.js search 安全架构师 --city 101010100 --template
node boss-cli.js jobs --page 1 --template
node boss-cli.js detail <securityId> --lid <lid> --template
```

- 不加任何参数：文字列表；`--json`：BOSS 原始接口结构；`--template`：归一化模板（字段说明见 [`boss-cli/schema/README.md`](./boss-cli/schema/README.md)）
- 接口自动处理：`code=37` 网关校验（自动开浏览器跑 `security.html` 拿 `__zp_stoken__` 后重放）、`code=7` 登录失效提示
- `code=35`（IP 异常行为）= 被临时风控，换网络/等一会再试
- 也可以 `import-curl` 从 DevTools 的 “Copy as cURL (bash)” 导入登录态
- 细节 / 逆向结论 / 字段映射见 [`boss-cli/README.md`](./boss-cli/README.md)

---

## 目录结构

```
skill-graph/
├── README.md
├── boss-cli/                 # BOSS直聘 CLI
│   ├── boss-cli.js
│   ├── package.json
│   ├── README.md
│   ├── lib/                  # api / http / session / login / gateway / normalize / keep-debug.js
│   └── schema/               # 归一化 JSON 模板 + JSON Schema + 说明
├── chrome-extensions/
│   └── keep-debug/           # Chrome MV3 反反调试扩展
│       ├── manifest.json
│       ├── keep-debug.js
│       └── README.md
└── har-capture/              # 不靠 DevTools 的 HAR 抓取
    ├── har-capture.js
    ├── package.json
    └── README.md
```

## 常见问题

- **按 F12 没反应 / 一开 DevTools 页面就被关** → 装 `keep-debug` 扩展。
- **要存一份 HAR，又不想开 DevTools** → `har-capture`（自动写文件，不用点 Export HAR）。
- **HAR 几百 MB / 导出卡死** → `har-capture --max-body 256` 或 `--no-body`，或用 `--include` 只录目标接口。
- **`boss-cli` 报 `code=7`** → 登录态失效，重新 `node boss-cli.js login`。
- **`boss-cli` 报 `code=37`** → 网关校验（会自动跑一次浏览器校验后重试；仍失败就重登录）。
- **`boss-cli` 报 `code=35`** → IP 被临时风控，换网络或等一会。

## 免责

仅供学习 / 内部研究使用，请遵守目标网站的条款与相关法律法规。
