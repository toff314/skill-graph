# wiki — 知识库 / Wiki · collector · 示例公司

- 工具：`wiki-mcp` 的 `confluence_search`
- CQL：`creator = currentUser() AND type = page ORDER BY lastModified DESC`（limit 50）
- 返回字段：`id / title / url / space / content`（可只用 title/url）
- 入口类型：`agent`

## 产物 `wiki.json`

```json
{"pages": [{"id": "...", "title": "...", "url": "..."}]}
```

写到 `$OUT/wiki.json`。
