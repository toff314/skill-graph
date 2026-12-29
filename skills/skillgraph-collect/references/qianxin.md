> 对应插件：`tengyun`（§1）· `jixiao`（§2）· `wiki`（§3）· `git` / `resume`（§4，通用）。插件说明见 `plugins/<id>/README.md`。

# 示例公司（tenant: qianxin）· 数据源接入

本文件是 `skillgraph-collect` 在**示例公司**租户下的取数说明（`SKILLGRAPH_TENANT=qianxin`）。
通用步骤见 [../SKILL.md](../SKILL.md)；产出的文件名与格式全公司统一。

## 1. 工时 / 项目：工时系统（MCP）

- 来源：本机已配置的**工时 MCP**（宿主已配 token，无需手动填 cookie）
- 相关 skill：`cs-tengyun-worklog`（同为工时的自然语言工作流）
- 调用（由 Agent 做，结果写文件）：

| 工具 | 参数 | 说明 |
|---|---|---|
| `get_work_log_query` | `fromDate`=90 天前、`toDate`=今天 | 近 90 天工时记录（含 date / content / hours / projectName / task） |
| `get_tasks_recently_used` | — | 最近使用的任务 |
| `get_project_list_v2` | `filter=all`, `pageSize=5`, `page=1` | 项目列表 |

落盘 `tengyun.json`：

```json
{"worklogs": [...], "tasks": [...], "projects": [...]}
```

## 2. 绩效：jixiao（CLI）

- 工具：`~/jixiao-cli/jixiao`（Linux）/ `jixiao.exe`（Windows）
- 鉴权：读 `~/.config/jixiao/auth`（或 CLI 当前目录 `.auth`、环境变量 `JIXIAO_AUTHORIZATION`）——
  值是绩效系统 `/api/performance/...` 请求的 `authorization` 头；**不要打印/粘贴到对话**。
- **环境限制**：公司 ZeroTrust 登录态只在 Windows（或公司网）生效；Linux 直连会 401。
- 命令：

```bash
jixiao periods --scope all                      # 找最新 period id（如 83）
jixiao all --period 83 --out jixiao.json        # 导出 my/superior indicator、team
```

- 兜底：拿不到实时接口时，可用已有 HAR 快照或导出的 JSON 直接当 `jixiao.json`。

## 3. 知识库 / Wiki：wiki MCP（wiki-mcp / Confluence）

- 工具：`wiki-mcp` 的 `confluence_search`
- CQL：`creator = currentUser() AND type = page ORDER BY lastModified DESC`（limit 50）
- 返回字段：`id / title / url / space / content`（可只用 title/url）
- 落盘 `wiki.json`：

```json
{"pages": [{"id": "...", "title": "...", "url": "..."}]}
```

## 4. 通用（与公司无关，脚本直接跑）

- Git 提交：`node scripts/collect_git.mjs --repo <repo> --since 2026-01-01`
- 简历：`python3 scripts/parse_resume.py <resume.pdf>`
