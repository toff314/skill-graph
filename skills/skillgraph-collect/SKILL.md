---
name: skillgraph-collect
description: 一句话采集个人全量数据（工时/项目、绩效、Git 提交、知识库文章、简历），汇总为 SkillGraph 可用的 personal-data.json。通用引擎；各公司系统的具体取数方式见 references/<tenant>.md（如 references/qianxin.md）。当用户说「采集我的技能数据」「把我的工时系统/绩效/简历/Git/Wiki 数据导出来」「一键获取我的技能图谱数据」时使用。
---

# SkillGraph 个人数据采集（一句话 · 通用引擎）

> ⚠️ 现状（2026-12）：应用内已改为**每个用户在「我的档案 → 采集配置」填自己的 MCP/token** → 保存后服务端自动采集（`server/collect.js#collectForPerson`，含 AI 详细分析），**不再提供 personal-data.json 导入入口**。
> 本 skill 仅作为**离线/外部环境**的一次性导出工具（产出的 `personal-data.json` 供参考/归档），不是应用内采集的主路径。

## 公司维度：先看 `references/<tenant>.md`

本 skill 只放**通用流程与统一产物格式**；每家公司的系统、MCP、CLI 都放在 `references/`：

| 租户 | 参考文件 |
|---|---|
| 示例公司（`qianxin`） | [`references/qianxin.md`](./references/qianxin.md) |
| 示例科技（`demo`，模板） | [`references/demo.md`](./references/demo.md) |
| 新公司 | 复制 [`references/_template.md`](./references/_template.md) → `references/<tenant>.md` 并填写 |

**确定当前租户**：
1. 环境变量 `SKILLGRAPH_TENANT`；
2. 或看 SkillGraph 的 `server/data/tenants/<id>/tenant.json`（缺省 `qianxin`）；
3. 都没有 → 问用户是哪家公司。

## 插件（数据源）

租户装了哪些数据源插件 = SkillGraph 仓库 `server/data/tenants/<tenant>/plugins.json` 的 `installed`；
每个插件的入口 / 产物 / 用法见 `plugins/<id>/README.md`（标准：`plugins/README.md`）。

| 插件 | 类型 | 说明 |
|---|---|---|
| `tengyun` | collector | 工时 / 任务 / 项目（工时 MCP） |
| `jixiao` | collector | 绩效（jixiao CLI） |
| `wiki` | collector | 知识库文章（wiki MCP） |
| `git` | collector | Git 提交（脚本） |
| `resume` | collector | 简历解析（脚本） |
| `boss` | jd | BOSS 直聘招聘 JD（boss-cli） |
| `onet` | reference | O*NET 离线基准数据 |

- 本 skill 负责**编排**：按当前租户 `installed` 的 `collector` 插件逐个采集 → 都写到 `$OUT/` → `build_personal.mjs` 汇总
- 插件的 `entry` 有两种：`script`（命令可直接跑，产物写 `$OUT`）/ `agent`（按 README 用 MCP / CLI 取数）
- 新公司：写自己的 `plugins/<id>/`（标准见 `plugins/README.md`）→ 加进 `plugins.json`（或管理员在系统「插件」页安装）

## 新员工 / 新环境

> 环境准备细节（MCP 怎么接、jixiao CLI 怎么用、没简历会怎样）见 [`references/setup.md`](./references/setup.md)。
> 装好后跑 `node scripts/doctor.mjs` 自检。

> 岗位、职级、团队等「问卷」字段在 **SkillGraph 系统 → 我的技能档案 → 初始化用户** 里填（系统侧）；
> 本 skill 只负责采集，不提供问卷。

1. **初始化信息卡（通常不用手填）**：`node scripts/init.mjs [--role backend]`
   - 自动探测：`name/email` ← `git config`；`repo` ← 当前 git 仓库；`resume` ← 在 当前目录 / `~/Downloads` / `~/Desktop` / `~` 找 `*简历*.pdf`；`tenant` ← `SKILLGRAPH_TENANT`（缺省 qianxin）
   - 唯一需要补的是 `role`（岗位）；也可以直接说一句「我是后端开发」让 Agent 补
   - 想覆盖某字段：`--name --email --resume --repo --gradeP --gradeT`
2. **本机准备（不用填 cookie / token）**
   - 工时 MCP 已配（宿主）；wiki MCP 已配（宿主）
   - 绩效 jixiao：`~/.config/jixiao/auth` 已写（或 Windows + 零信任上跑 `jixiao.exe`）
   - 简历 PDF（可选）、本地 git 仓库路径存在
3. **自检**：`node scripts/doctor.mjs`
4. **说一句话**：「采集我的技能图谱数据」→ Agent 读 `me.json` + `references/<tenant>.md` → 跑完所有步骤 → `personal-data.json` + `summary.md`

**一键导出（可选）**：`node scripts/build_personal.mjs --dir $OUT --pack` → `personal-data-<date>.tgz`（含 `personal-data.json`、`summary.md` 和各路 raw）

## 五类数据（通用骨架）

| 数据 | 谁做 | 产物 | 是否公司相关 |
|---|---|---|---|
| Git 提交 | `scripts/collect_git.mjs` | `git.json` | 通用 |
| 简历 | `scripts/parse_resume.py` | `resume.json` | 通用 |
| 工时 / 项目 | 按 `references/<tenant>.md` | `tengyun.json`（统一格式） | 公司相关 |
| 绩效 | 按 `references/<tenant>.md` | `jixiao.json`（统一格式） | 公司相关 |
| 知识库 / Wiki | 按 `references/<tenant>.md` | `wiki.json`（统一格式） | 公司相关 |

## 执行步骤

设 `OUT` 为本次采集目录（默认 `~/.skillgraph/collect/<YYYY-MM-DD>/`）：

```bash
OUT=~/.skillgraph/collect/$(date +%F); mkdir -p "$OUT"
```

1. **Git**：`node scripts/collect_git.mjs --repo <本地仓库> --since 2026-01-01 --out "$OUT/git.json"`
2. **简历**：`python3 scripts/parse_resume.py <简历.pdf> --out "$OUT/resume.json"`
3. **工时 / 项目**：读 `references/<tenant>.md` → 产出 `$OUT/tengyun.json`
4. **绩效**：读 `references/<tenant>.md` → 产出 `$OUT/jixiao.json`
5. **知识库 / Wiki**：读 `references/<tenant>.md` → 产出 `$OUT/wiki.json`
6. **汇总**：`node scripts/build_personal.mjs --dir "$OUT"` → `personal-data.json` + `summary.md`

缺哪一路自动跳过（`sources.*.available` 缺省），不中断。

## 统一输入格式（公司无关）

```jsonc
// tengyun.json：工时 / 任务 / 项目
{ "worklogs": [{ "hours": 2.5, "projectName": "…", "content": "…" }], "tasks": [], "projects": [] }

// jixiao.json：绩效（字段同 SkillGraph 的 jixiao all 输出）
{ "period": 83, "participant": { "name": "…", "sold": { "staffName": "…", "unitFullName": "…", "superiorName": "…" } },
  "detail": { "workResult": [], "processManagement": [] }, "superiorIndicators": { "superIndicators": [] } }

// wiki.json：知识库 / 文章
{ "pages": [{ "title": "…", "url": "…" }] }
```

## 脚本

| 脚本 | 入参 | 输出 |
|---|---|---|
| `scripts/collect_git.mjs` | `--repo --since --author --out` | 提交统计 JSON |
| `scripts/parse_resume.py` | `<resume.pdf> --out` | 字数 + 关键词 JSON |
| `scripts/init.mjs` | `--name --email --role --repo [--resume --tenant --gradeP --gradeT]` | `~/.skillgraph/me.json` |
| `scripts/doctor.mjs` | — | 环境自检（缺什么 / 可跳过什么） |
| `scripts/build_personal.mjs` | `--dir [--pack]` | `personal-data.json` + `summary.md`（+ `.tgz`） |

## 凭据与安全

- 只使用**本机已配置**的 MCP / CLI 凭据（如 MCP 配置、`~/.config/jixiao/auth`），skill 与脚本**不索取、不保存、不打印**任何 cookie / token。
- 不在对话里粘贴凭据；需要时提示用户写到本机文件。

## 输出之后

- `personal-data.json` 可交给 SkillGraph（技能证据候选），**不直接写库、不直接改技能等级**（仍走「待确认 → 上级/评委确认」）。
