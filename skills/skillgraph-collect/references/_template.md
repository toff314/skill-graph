# <公司名>（tenant: <id>）· 数据源接入（模板）

> 复制本文件为 `references/<tenant>.md`，把下面各节换成该公司的实际系统/命令。
> 通用流程见 [../SKILL.md](../SKILL.md)；**产出文件名与格式不要改**（否则 `build_personal.mjs` 读不到）。

## 1. 工时 / 项目 → `tengyun.json`

- 系统：<系统名，如 XX 工时系统>
- 方式：<MCP / CLI / 导出文件 / API>
- 工具 / 命令：
  - <tool/command>
- 期望格式：`{"worklogs":[{"hours":0,"projectName":"","content":""}],"tasks":[],"projects":[]}`

## 2. 绩效 → `jixiao.json`

- 系统：<系统名>
- 方式：<MCP / CLI / 导出文件>
- 工具 / 命令：
  - <command>
- 期望格式：`{"period":0,"participant":{"name":"","sold":{"staffName":"","unitFullName":"","superiorName":""}},"detail":{"workResult":[],"processManagement":[]},"superiorIndicators":{"superIndicators":[]}}`

## 3. 知识库 / 文章 → `wiki.json`

- 系统：<Confluence / 飞书文档 / 内部 Wiki>
- 工具 / 查询：<MCP / API>
- 期望格式：`{"pages":[{"title":"","url":""}]}`

## 4. 通用（无需公司适配）

- Git 提交：`node scripts/collect_git.mjs --repo <repo> --since <YYYY-MM-DD> --out <dir>/git.json`
- 简历：`python3 scripts/parse_resume.py <resume.pdf> --out <dir>/resume.json`
