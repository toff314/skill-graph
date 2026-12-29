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
