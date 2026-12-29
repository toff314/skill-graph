# tengyun — 工时系统（工时 / 任务 / 项目）· collector · 示例公司

- 来源：本机已配置的**工时 MCP**（宿主已配 token，无需手动填 cookie）
- 相关 skill：`cs-tengyun-worklog`
- 入口类型：`agent`（由 AI Agent 按本文件调 MCP 取数，写产物）

## 取数步骤

| 工具 | 参数 | 说明 |
|---|---|---|
| `get_work_log_query` | `fromDate`=90 天前、`toDate`=今天 | 近 90 天工时记录（含 date / content / hours / projectName / task） |
| `get_tasks_recently_used` | — | 最近使用的任务 |
| `get_project_list_v2` | `filter=all`, `pageSize=5`, `page=1` | 项目列表 |

## 产物 `tengyun.json`

```json
{"worklogs": [...], "tasks": [...], "projects": [...]}
```

写到本次采集目录 `$OUT/tengyun.json`。缺数据可跳过（不阻塞其它插件）。
