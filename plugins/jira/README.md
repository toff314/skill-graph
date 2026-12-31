# jira — Jira（MCP）· collector · 示例公司

- 来源：**个人 Jira MCP 地址**（`creds.jiraMcpUrl`，在「我的档案 → 采集配置」填写；按个人保存，只本人可见）
- 工具：`jira_search`
- JQL：`assignee = currentUser() ORDER BY updated DESC`（limit 50；fields：`summary,status,updated,issuetype,project`）
- 入口类型：`agent`

## 产物 `jira.json`

```json
{"total": 12, "issues": [{"key": "SEC-123", "summary": "...", "status": {"name": "In Progress"}, "issuetype": {}, "project": {}}]}
```

写到 `$OUT/jira.json`。缺数据可跳过（不阻塞其它插件）。

> 插件本身没有租户级全局参数（`config: []`）：MCP 地址是个人凭据，与工时 MCP / Wiki MCP 同一存放方式；本插件只声明「Jira 是已安装的数据源」——装了才显示采集配置里的 Jira 字段、才会 `collectJira()`。
