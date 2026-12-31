# jixiao — 绩效系统 · collector · 示例公司

- 工具：`~/jixiao-cli/jixiao`（Linux）/ `jixiao.exe`（Windows）
- 鉴权：读 `~/.config/jixiao/auth`（或 CLI 当前目录 `.auth`、环境变量 `JIXIAO_AUTHORIZATION`）——
  值是绩效系统 `/api/performance/...` 请求的 `authorization` 头；**不要打印/粘贴到对话**。
- 环境限制：公司 ZeroTrust 登录态只在 Windows（或公司网）生效；Linux 直连会 401。
- 入口类型：`agent`（由 AI Agent 跑下面的命令，或用户导出 JSON）

## 取数步骤

```bash
jixiao periods --scope all                      # 找最新 period id（如 83）
jixiao all --period 83 --out "$OUT/jixiao.json" # 导出 my/superior indicator、team
```

兜底：拿不到实时接口时，可用已有 HAR 快照或导出的 JSON 直接当 `jixiao.json`。

## 产物 `jixiao.json`

```json
{"period": 83, "participant": {"name": "…", "sold": {"staffName": "…", "unitFullName": "…", "superiorName": "…"}},
 "detail": {"workResult": [], "processManagement": []}, "superiorIndicators": {"superIndicators": []}}
```

（字段同 `jixiao all` 输出）

## 零信任环境（TrustAgent）

公司零信任只放行「奇安信可信浏览器」访问绩效系统（服务端 node fetch 会被 TrustAgent 拒绝并弹「请使用公司资产+奇安信可信浏览器访问此业务」，reasonCode 9999）。
服务端采集绩效时，若本机装了可信浏览器（或设环境变量 `QAXBROWSER_PATH`），会起一个**无头可信浏览器**（独立临时 profile，不干扰正在用的浏览器），用 CDP 在页面上下文里 fetch 绩效接口；没装则退回服务端直连。需要 Node ≥ 22（全局 WebSocket）。
