# 示例科技（tenant: demo）· 数据源接入（通用模板示例）

这是一个**通用模板租户**的参考文件，演示非示例公司公司如何接入。

## 1. 工时 / 项目：工时系统（示例）

- 方式：导出 CSV / JSON（示例）→ 转成 `tengyun.json`
- 期望格式：

```json
{"worklogs": [{"hours": 2.0, "projectName": "示例项目", "content": "..."}], "tasks": [], "projects": []}
```

## 2. 绩效：绩效系统（示例）

- 方式：导出 JSON → `jixiao.json`
- 期望格式：

```json
{"period": 1, "participant": {"name": "…", "sold": {"staffName": "…", "unitFullName": "…", "superiorName": "…"}},
 "detail": {"workResult": [], "processManagement": []}, "superiorIndicators": {"superIndicators": []}}
```

## 3. 知识库：知识库文章（示例）

- 方式：导出文章列表 → `wiki.json`
- 期望格式：

```json
{"pages": [{"title": "…", "url": "…"}]}
```

## 4. 通用（脚本）

- Git 提交 / 简历：同 `qianxin.md`，脚本与公司无关。
