# boss-cli — BOSS直聘信息获取 CLI

基于 HAR 抓包 + JS 逆向（web-reverse-engineering 技能）整理出来的命令行工具，不依赖浏览器插件。

## 逆向结论（HAR + main.js）

**接口**（`www.zhipin.com`）：

| 用途 | 路径 | 参数 |
|---|---|---|
| 推荐职位 | `/wapi/zpgeek/recommend/job/list.json` | `expectId`（conditions 里的 expectList[].encryptId）、`pk=cpc_job_index_beijing`、`sortType=1/2`、`page` |
| 推荐筛选条件 | `/wapi/zpgeek/recommend/conditions.json` | 无 |
| 搜索职位 | `/wapi/zpgeek/search/joblist.json` | `query`、`city=101010100`、`page`、`pageSize` |
| 职位详情 | `/wapi/zpgeek/job/detail.json` | `securityId`、`lid`、`sessionId` |
| 搜索热词 | `/wapi/zpgeek/suggest/searchhotword.json` | `historyQuery` |
| 账号状态 | `/wapi/zpuser/h5/account/getStatus` | 无 |

**鉴权头**（从 `main.js` 的 `beforeSend` 逆向）：

```js
xhr.setRequestHeader("token", window.top._PAGE.token.split("|")[0]);   // 页内 _PAGE.token
xhr.setRequestHeader("traceId", generateBossTraceID());                // F- 开头 26 位
var n = Cookie.get("bst");
xhr.setRequestHeader("zp_token", n);                                   // cookie 里的 bst
```

**Cookie**：`zp_at`（登录态，HttpOnly）、`bst`（= zp_token）、`__zp_stoken__`（网关 token）、`wt2` 等。

无登录态访问会返回：
- `{"code":7,"message":"当前登录状态已失效"}`（推荐/conditions/status）
- `{"code":37,"message":"您的环境存在异常.","zpData":{"seed","name","ts"}}`（search/detail —— 网关 `__zp_stoken__` 校验）

## 为什么登录态用“自己开 Chrome 登录”而不是读你现有 Chrome 的 cookie

Chrome 127+ 的 cookie 是 **v20 App-Bound 加密**，只有 Chrome 在**默认 user-data-dir** 下才能解密（Chromium 源码 `GetAppBoundEncryptionSupportLevel` 里 `kNotUsingDefaultUserDataDir` 直接禁用）。
把 Default 配置复制一份给 puppeteer 用是解不开的（实测 cookie 会被清空），所以绕开：**让 CLI 自己开一个 Chrome 窗口登录，用 CDP 直接从浏览器内存里拿 cookie**。

## 安装 & 用法

```powershell
cd boss-cli
npm i        # 装 puppeteer-core；需要本机有 Chrome/Edge（找不到就设 CHROME_PATH）
```

```powershell
# 方式 A：打开登录窗口（扫码/验证码），登录成功后自动保存登录态并关窗口
node boss-cli.js login

# 方式 B：从 Chrome DevTools 的 “Copy as cURL (bash)” 导入
#   在 zhipin.com 页面 F12 → Network → 右键任意 /wapi 请求 → Copy → Copy as cURL (bash)
#   存成 txt 后：
node boss-cli.js import-curl curl.txt
#   或者直接粘贴：Get-Clipboard | node boss-cli.js import-curl

# 常用命令
node boss-cli.js status                       # 登录态是否有效
node boss-cli.js conditions                   # 看 expectList（拿 expectId）
node boss-cli.js jobs                         # 推荐职位（第 1 页）
node boss-cli.js jobs --page 2 --json
node boss-cli.js search 安全架构师 --city 101010100
node boss-cli.js detail <securityId> --lid <lid>
node boss-cli.js hotwords
node boss-cli.js api /wapi/zpgeek/recommend/conditions.json   # 调任意同站 GET
```

登录态存于 `~/.boss-cli/session.json`。

## 网关校验（code=37 环境异常）的自动处理

`search` / `detail` 这类接口会触发网关校验：返回 `code=37` + `zpData:{seed,name,ts}`。站点原流程是跳 `/web/passport/zp/security.html?...` → 加载 `/web/passport/zp/security-js/<name>.js` → 用里面混淆过的 `ABC(seed, ts)` 算 `__zp_stoken__` 写 cookie → 跳回页面。

实测两件事：
- 直接在 node 里用 vm 跑 `ABC` 算 token，服务端不认（脚本把 navigator/screen 等环境也算进 token）；
- **headless** Chrome 走 `security.html` 也算失败（`navigator.webdriver=true`），**有界面**的 puppeteer Chrome（`--disable-blink-features=AutomationControlled`）就能算过（in-page fetch 返回 code 0，node 请求也 code 0）。

所以 `lib/gateway.js` 是这样实现的：`http.get` 遇到 code=37 → 用 puppeteer 开一个有界面的 Chrome（带 `keep-debug.js`）→ 把 session 的 cookie 塞进去 → 打开 `security.html?seed&name&ts` → 等它跳回 `_security_check` → CDP 读回新的 cookie（`__zp_stoken__` / `bst` 等）写回 session → 重放原请求。

**会短暂弹一下 Chrome 窗口**（约 3–5 秒) 然后自动关闭。

验证记录（2026-12-28，真实登录态）：`status` ✓、`conditions` ✓（3 个 expect）、`jobs` ✓ 15 条、`search 安全架构师` ✓ 15 条、`detail <securityId> --lid <lid>` ✓（jobInfo/bossInfo/brandComInfo 等完整返回）。

## 归一化输出（给上游系统的 JSON 模板）

`search` / `jobs` / `detail` 加 `--template`，输出 schema/boss-jobs.schema.json 定义的归一化结构（跟 schema/boss-jobs.template.json 一致）：

```powershell
node boss-cli.js search 安全架构师 --city 101010100 --template
node boss-cli.js jobs --page 1 --template
node boss-cli.js detail <securityId> --lid <lid> --template
```

- 字段映射：`lib/normalize.js`（jobId←encryptJobId、title←jobName、salary←salaryDesc 解析出 minK/maxK/months、company.*←brand*、recruiter.*←boss*、benefits←welfareList、skills 逗号串拆数组 …）
- 顶层带 `query` / `hasMore` / `capturedAt`；`search` 的 `cityCode` 用 `--city` 回填，`jobs`（recommend）带 `expectId`
- `detail --template` 尽量从 `jobInfo/bossInfo/brandComInfo` 里取字段（description/address/经纬度只有 detail 有）
- 不加 `--template` 时行为不变：`--json` 仍是 BOSS 原始结构，不加参数是文字列表

## 注意

- `login` 会用一个临时 Chrome profile 打开 `https://www.zhipin.com/web/user/`，窗口里选「APP扫码登录」或「验证码登录」；登录成功后 CLI 轮询到 cookie `zp_at` 就会自动保存并关窗（默认最多等 5 分钟，可 `--timeout 600`）。
- `login` 打开的窗口会自动注入 `lib/keep-debug.js`（上次写的防关闭脚本），避免登录页在自动化/DevTools 下被站点自毁跳 about:blank。
- 若返回 `code=37`：CLI 会自动开 Chrome 跑一遍 security 校验后重试（见上）。如果自动校验后仍失败，重新 `login` 完整登录。
- 接口字段来自 2026-12-28 的 HAR；站点改版后可能需要重新抓包对参数。
