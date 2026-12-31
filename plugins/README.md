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
├── jira/                ← 示例公司：Jira（collector · agent）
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
| `reference` | 只读基准数据（不采集） | 数据文件 + 读取模块 | onet / grade |
| `graph` | 可选图分析（Neo4j） | 节点/边投影（HTTP Transaction API） | neo4j |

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

### config（全局参数）

`config` 只放**租户级全局参数**（所有员工共用一份的接入参数），值存 `store.data.pluginConfig[id]`（db 表，运行时数据，不进仓库）。

- **不放个人数据**：简历、git 仓库/邮箱、绩效个人授权 → 存 `people` 表（个人字段）
- **不放固定目录**：O*NET 数据目录固定 `server/data/onet`（安装时下载到默认目录），不用配置
- 页面：`系统 → 插件 → 配置`

| 字段 | 必填 | 说明 |
|---|---|---|
| `key` | ✅ | 参数标识（插件内唯一） |
| `label` | ✅ | 显示名 |
| `type` | ✅ | `text` / `secret`（secret 在页面打码、输入框用 password） |
| `required` | ❌ | 是否必需 |
| `where` | ✅ | 归属说明（一般「全局参数（租户级，存表）」） |
| `how` | ✅ | 怎么填 |
| `default` | ❌ | 默认值（页面 placeholder） |

| 插件 | 全局参数（config 表） | 个人数据（`people` 表：`creds` / 字段） |
|---|---|---|
| `tengyun` | `mcpServer`（一般不用填） | **`creds.tengyunMcpUrl`**（每人填自己的 MCP 地址，如 `https://mcp.example.com/tengyun/<token>`） |
| `wiki` | `mcpServer` | **`creds.wikiMcpUrl`**（`https://mcp.example.com/wiki/v1/<token>`） |
| （jira） | — | `creds.jiraMcpUrl`（`https://mcp.example.com/jira/v2/<token>`，暂存待用） |
| `jixiao` | `baseUrl` | `creds.jixiaoToken`（个人 authorization） |
| `git`（GitLab） | `baseUrl`（GitLab 站点地址，自动补 `/api/v4`） | `creds.gitToken`（GitLab PRIVATE-TOKEN；`GET /api/v4/user` + `/users/:id/events`） |
| `jira`（MCP） | — | `creds.jiraMcpUrl`（`jira_search`：assignee = currentUser()） |
| `boss` | — | `creds.bossPhone` + 登录态（页面手机号+验证码登录，接口待接入） |
| `git` | — | `creds.gitToken`、`repo`（代码仓库）、`email` |
| `resume` | — | `resume`（简历解析结果：onboarding / 初始化用户上传时存） |
| `onet` | —（默认目录 `server/data/onet`） | — |

个人采集配置在「我的档案 → 采集配置」填（`PUT /api/me/creds`），**只本人可见**（`/api/bootstrap` 会裁掉别人的 `creds`）。
保存后服务端会**自动**按 `tengyunMcpUrl` / `wikiMcpUrl` 调 MCP 采集（`server/mcp.js` + `server/collect.js`）：
- 工时系统：`get_work_log_query`（近 90 天）+ `get_tasks_recently_used` + `get_project_list_v2` → `person.tengyun` 摘要 + 技能证据（`t:"工时系统"`）
- Wiki：`confluence_search`（`creator = currentUser() AND type = page`，50 篇）→ `person.wiki` 摘要 + 技能证据（`t:"Wiki"`）
- GitLab：`GET /api/v4/user` + `GET /api/v4/users/:id/events`（当年）→ `person.gitlab` 摘要（push 次数 / 项目 / commit）+ 技能证据（`t:"GitLab"`）
- Jira：MCP `jira_search`（`assignee = currentUser() ORDER BY updated DESC`，50 条）→ `person.jira` 摘要 + 技能证据（`t:"Jira"`）
- 绩效系统（jixiao）：用插件全局 `baseUrl` + 个人 `creds.jixiaoToken`（`authorization` 头）调 `/api/performance/person/*`（考核期 → 我的考核 → 指标明细 → 上级指标 → 团队成员）→ `person.jixiao` 摘要 + 技能证据（`t:"绩效"`）
- 也可手动 `POST /api/me/collect` 重新采集；单个来源失败不影响另一个

### install（安装动作）

`plugin.json` 可选 `install: { command, target, note }`：

- 点「安装」→ 服务端在仓库根执行 `command`，成功后把插件加入已安装列表
- 例：`onet` → `node scripts/fetch-onet.mjs`，把 O*NET 31.1 数据下载到默认目录 `server/data/onet`
- 没有 `install` 的插件：安装 = 为当前租户启用（插件代码随仓库，无需下载）
- API：`POST /api/plugins/:id/install`（admin）；卸载：`PUT /api/plugins` 传去掉该 id 的 `installed`
- 安装效果：概览「数据源插件」、插件页状态、其他页面相关入口都会跟着出现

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
| `grade` | reference | 示例公司 | — | `plugins/grade/grade-standards.json`（安装时写入 `meta.gradeStandards`） |
| `neo4j` | graph | 通用 | —（可选） | 人—技能—项目—团队 关系图（`/api/neo4j/sync`） |

## 9. 插件边界（谁拉什么 · 必采/可选 · 用在哪一步 · 谁用）

详见 `docs/prd-gamification.md` §4。速查：

| 插件 | 必采 | 可选 | 用在哪一步 | 谁触发 | AI / 程序 |
|---|---|---|---|---|---|
| `tengyun` | 近 90 天工时 / 任务 / 项目 | — | 技能证据 → 技能分（工时公式） | 本人配置后自动 / 手动 | 程序（MCP） |
| `wiki` | 我创建的文章 | — | 技能证据 → 技能分 | 本人 | 程序（MCP） |
| `git` | 我的提交 / 项目 | — | 技能证据 → 技能分 | 本人 | 程序（GitLab API） |
| `jixiao` | 当前期绩效指标 / 自评 | 过程 / 复盘 | 绩效闭环 + 技能分 | 本人（token） | 程序 |
| `resume` | 简历文本 | — | 初始技能与等级（onboarding） | 本人 / COE | 程序（提文本）+ **AI**（技能+等级） |
| `boss` | 搜索职位 (`jobs`) | 搜索公司 (`companies`) | JD → 词典 / 岗位 / 岗位矩阵 | COE / 管理员 | 程序（BOSS 接口 + 网关校验）+ **AI**（JD 分析） |
| `onet` | 离线基准（安装时下载） | — | 技能 `refs` 锚点 / RIASEC 测评 / 岗位匹配 | 全员 | 程序（离线 CSV） |
| `grade` | 任职资格标准 | — | 职级 ↔ 能力等级、`gradeExpect` | HRBP / COE | 程序（插件数据） |
| `neo4j` | — | 图连接（可选） | HRBP 关系分析 / 成长历程图 | HRBP / 管理员 | 程序（HTTP Transaction API；不装用内置降级） |

> 插件驱动界面：`installed` 里没有的插件不显示对应入口/配置项（没装 `boss` 不显示 JD 洞察；没装 `grade` 不显示任职资格；采集配置只显示已装插件的字段）。
