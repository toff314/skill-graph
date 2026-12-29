# SkillGraph 插件标准（v1）

**一句话**：插件 = 一类数据源的接入包。放在 `plugins/<id>/`，带 `plugin.json` 清单；租户在 `server/data/tenants/<tenant>/plugins.json` 里声明装了哪些插件。

> 公司无关：SkillGraph 引擎不认识任何具体系统（工时系统 / 绩效 / Wiki / BOSS…）。
> 示例公司 = 默认装了 `tengyun` / `jixiao` / `wiki` / `git` / `resume` / `boss` / `onet`；
> 其他公司写自己的插件目录并加到 `plugins.json` 即可（见 §7）。

## 1. 目录结构

```
plugins/
├── README.md            ← 本标准
├── _template/           ← 新插件模板（复制即用）
│   ├── plugin.json
│   ├── collect.mjs
│   └── README.md
├── tengyun/             ← 示例公司：工时系统（collector · agent）
├── jixiao/              ← 示例公司：绩效（collector · agent）
├── wiki/                ← 示例公司：知识库（collector · agent）
├── git/                 ← 通用：Git 提交（collector · script）
├── resume/              ← 通用：简历解析（collector · script）
├── boss/                ← 通用：BOSS 直聘 JD（jd · script），内含 boss-cli / 扩展 / har-capture
└── onet/                ← 通用：O*NET 离线基准（reference）
```

`plugins/<id>/` 必须有 `plugin.json` 和 `README.md`；脚本 / schema / 数据按需放同目录（自包含）。

## 2. 插件类型 kind

| kind | 用途 | 产物 | 例子 |
|---|---|---|---|
| `collector` | 个人数据采集（给个人档案提供技能证据） | 归一化 JSON（见 §5） | tengyun / jixiao / wiki / git / resume |
| `jd` | 招聘 JD 数据 | `boss-jobs` 模板 JSON（`schemaVersion: "1.0"`） | boss |
| `reference` | 只读基准数据（不采集） | 数据文件 + 读取模块 | onet |

## 3. plugin.json（清单）

```json
{
  "id": "tengyun",
  "name": "工时系统（工时 / 任务 / 项目）",
  "version": "1.0.0",
  "kind": "collector",
  "description": "通过本机工时 MCP 拉取近 90 天工时、最近任务、项目列表 → tengyun.json",
  "author": "core",
  "tenants": ["qianxin"],
  "requires": ["工时 MCP（宿主已配）"],
  "entry": { "type": "agent", "doc": "README.md" },
  "outputs": ["tengyun.json"],
  "capabilities": ["worklogs", "tasks", "projects"],
  "config": [
    {
      "key": "mcp",
      "label": "工时 MCP server",
      "type": "mcp",
      "required": true,
      "where": "宿主（Agent）的 MCP 配置",
      "how": "在 MCP 配置里加工时系统 server（token 由宿主管理）"
    }
  ],
  "docs": "README.md"
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 唯一标识 `[a-z0-9-]+`，**必须与 `plugins/` 下目录名一致**（= 仓库里的插件包名） |
| `name` | ✅ | 显示名（中文） |
| `version` | ✅ | semver（`1.0.0`） |
| `kind` | ✅ | `collector` / `jd` / `reference` |
| `description` | ✅ | 一句话说明 |
| `author` | ❌ | 作者 / 公司（外部公司写自己的） |
| `tenants` | ❌ | 适用租户数组；缺省 `["*"]`（通用）；`["qianxin"]` = 只给示例公司 |
| `entry` | ❌ | 采集入口（见 §4）；`reference` 不需要 |
| `outputs` | ❌ | 产物文件名（相对输出目录 `$OUT`） |
| `capabilities` | ❌ | 能力标签：`worklogs` `tasks` `projects` `perf` `wiki` `commits` `resume` `jobs` … |
| `requires` | ❌ | 依赖的环境说明（MCP / CLI / 凭据；仅展示，不做校验） |
| `config` | ❌ | 配置项清单（要配什么 / 放哪 / 怎么配；见下） |
| `schema` | ❌ | 产物 JSON Schema 路径（相对插件目录，可选） |
| `docs` | ❌ | 文档入口，默认 `README.md` |

### config（配置要求）

凭据**只放本机**（不进仓库、不进 db）；`plugin.json` 里只写「要什么、放哪、怎么配」。
系统「插件」页会显示每项的 `where`，`doctor.mjs` 会按 `type` 自动自检。

| 字段 | 必填 | 说明 |
|---|---|---|
| `key` | ✅ | 配置项标识（插件内唯一） |
| `label` | ✅ | 显示名 |
| `type` | ✅ | `mcp` / `file` / `env` / `cli` / `me` |
| `required` | ❌ | 是否必需（缺了只跳过该插件，不阻塞其他插件） |
| `where` | ✅ | 配在哪（路径 / 位置） |
| `how` | ✅ | 怎么配（一句话步骤） |

| type | 含义 | 附加字段 | doctor 校验 |
|---|---|---|---|
| `mcp` | MCP server（宿主配置，token 由宿主管理） | — | 仅提示（无法自动检测） |
| `file` | 本机凭据/配置文件 | `path`（可含 `~`）、`env`（可选替代） | 文件存在且非空（或 env 非空） |
| `env` | 环境变量 | `env` | 非空 |
| `cli` | 命令行工具 | `bins`（候选：命令名或绝对路径） | PATH 或绝对路径存在 |
| `me` | `~/.skillgraph/me.json` 字段 | `field` | 字段非空 |

示例（绩效）：`jixiao` 的 `authorization` 头（`file` / env `JIXIAO_AUTHORIZATION`）；
`boss` 的登录态（`~/.boss-cli/session.json`）；
`tengyun` / `wiki` 是 `mcp` 类型（宿主 MCP 配置）；`git` 是 `me` 类型（`repo` / `email`，**不需要 token**）；`onet` 只需 `npm run onet:fetch`。

### 页面配置（推荐）

所有插件参数都可在 **系统页面 → 「插件」→ 配置** 里填写，不用改文件 / 跑命令：

- 页面按每个插件的 `config` 自动生成表单（`key` 即字段名）
- 保存：`PUT /api/plugins/:id/config` `{ values: { key: "value" } }`（仅管理员）；留空 = 清除该项
- 存哪里：运行时数据 `store.data.pluginConfig[id]`（`server/data/db.json`，**不进仓库、不进租户 JSON**）
- 读：`GET /api/plugins` / `GET /api/bootstrap` 的每个插件带 `configured: { key: bool }`；管理员额外带 `values`
- 审计：`plugin.config`（只记 key，不记值）

## 4. entry（采集入口）

1. **script** — 一条可直接执行的命令，产物写到 `${OUT}`：
   ```json
   "entry": { "type": "script", "command": "node collect.mjs --out \"${OUT}/git.json\"" }
   ```
   - `${OUT}` = 本次采集输出目录（调用方创建）；脚本也可以直接接收别的参数（如 `${RESUME}`），在 README 里说明
   - 退出码 0 = 成功
2. **agent** — 没有纯脚本入口：由 AI Agent（或人）按 `README.md` 里的步骤（MCP / CLI / 手动导出）取数，把产物写到 `${OUT}/<output>`：
   ```json
   "entry": { "type": "agent", "doc": "README.md" }
   ```
3. **无 entry** — `reference` 类（只读数据 + 读取模块）。

## 5. 产物契约

**collector**（文件名固定、结构公司无关）：

| 文件 | 结构 |
|---|---|
| `tengyun.json` | `{ "worklogs": [...], "tasks": [...], "projects": [...] }` |
| `jixiao.json` | `{ "period": 83, "participant": {...}, "detail": {...}, "superiorIndicators": {...} }`（同 jixiao CLI 输出） |
| `wiki.json` | `{ "pages": [{ "id": "...", "title": "...", "url": "..." }] }` |
| `git.json` | `{ "source": "git", "repo", "author", "since", "total", "byMonth", "byType", "topDirs", "collectedAt" }` |
| `resume.json` | `{ "source": "resume", "file", "chars", "keywords", "collectedAt" }` |

**jd**：

- `boss-jobs.json` — BOSS 直聘归一化模板，schema：`plugins/boss/boss-cli/schema/boss-jobs.schema.json`
  （`schemaVersion: "1.0"`、`source: "boss.zhipin.com"`、`jobs: [...]`）

**reference**：

- 数据放约定位置（onet：`server/data/onet/*.csv` + 读取模块 `server/onet.js`），不写 `$OUT`。

**公共约定**

- 缺数据就跳过（不写文件或写空数组），**不阻塞**其他插件
- 凭据只从本机已有配置读（MCP 配置 / `~/.config/...`）；**不向对话索取、不打印、不提交进仓库**
- 时间用 ISO8601；公司专有字段统一塞到 `raw`
- 新插件不要改引擎代码；确实需要引擎支持时提 issue

## 6. 租户安装（默认装哪些插件）

`server/data/tenants/<tenant>/plugins.json`：

```json
{ "installed": ["tengyun", "jixiao", "wiki", "git", "resume", "boss", "onet"] }
```

| 租户 | 默认已装 |
|---|---|
| `qianxin`（示例公司） | `tengyun` `jixiao` `wiki` `git` `resume` `boss` `onet` |
| `demo`（示例公司） | `git` `resume` `boss` `onet` |

规则：

- 没在 `installed` 里的插件 = 未安装（不执行、不报错）
- 插件的 `tenants` 不含当前租户且不是 `*` → 视为不兼容
- `GET /api/plugins` 返回全部插件 + 当前租户是否已安装；页面「插件」可查看/开关

## 7. 新增一个插件（5 步）

```bash
cp -r plugins/_template plugins/acme-hr
```

1. 改 `plugins/acme-hr/plugin.json`：`id` 必须 = 目录名，`tenants` 填你的租户（或 `["*"]`）
2. 实现采集：`script` 写 `collect.mjs`（读 `--out`），或 `agent` 写好 `README.md` 的取数步骤，或 `reference` 放数据
3. 在 `server/data/tenants/<tenant>/plugins.json` 的 `installed` 加 `"acme-hr"`
4. 自测：`node plugins/acme-hr/collect.mjs --out /tmp/out` 看产物是否符合 §5
5. 重启服务，打开页面「插件」确认已安装

## 8. 现有插件一览

| id | kind | 适用 | 入口 | 产物 |
|---|---|---|---|---|
| `tengyun` | collector | 示例公司 | agent（工时 MCP） | `tengyun.json` |
| `jixiao` | collector | 示例公司 | agent（jixiao CLI） | `jixiao.json` |
| `wiki` | collector | 示例公司 | agent（wiki MCP） | `wiki.json` |
| `git` | collector | 通用 | script（`collect_git.mjs`） | `git.json` |
| `resume` | collector | 通用 | script（`parse_resume.py`） | `resume.json` |
| `boss` | jd | 通用 | script（`boss-cli`） | `boss-jobs.json` |
| `onet` | reference | 通用 | — | `server/data/onet` |
