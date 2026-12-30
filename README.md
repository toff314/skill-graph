# SkillGraph v2 · 技能图谱与绩效闭环

北邮《数字人力资源管理》结课作业 · 生产版实现。

前端 Vue 3 + Vite，后端 Node.js + Express（JSON 文件持久化，可平滑替换为 PostgreSQL / SQLite）。

仓库同时包含**数据源插件**（`plugins/`，标准见 [plugins/README.md](./plugins/README.md)）：BOSS 直聘 JD（`boss`）、工时系统/绩效/Wiki（示例公司）（`tengyun` `jixiao` `wiki`）、Git/简历（`git` `resume`）、O*NET 离线基准（`onet`）。

## 快速开始

### 一键初始化（新环境）

脚本按系统分两份，干的事一样（可重复执行，已有的跳过）：

```bash
bash scripts/init-env.sh          # Linux / macOS（= npm run init）；可加 --skip-system / --no-sgrep / --no-chrome / --with-neo4j
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts/init-env.ps1   # Windows（= npm run init:win）；可加 -SkipSystem / -NoSgrep / -NoChrome / -WithNeo4j
```

| 类别 | 内容 |
|---|---|
| 系统依赖 | Linux：`python3`（DOCX）、`pdftotext`（PDF）、`Xvfb`（BOSS 登录跑 Chrome）、`ripgrep`、`curl`、`git`；Windows：`Python`、`pdftotext`（Poppler，winget `oschwartz10612.Poppler`）、`git`（无 Xvfb，浏览器直接跑在桌面） |
| 语言 | Node.js 22+（Linux 用 NodeSource / Windows 用 winget `OpenJS.NodeJS.LTS`）+ npm；Rust（rustup minimal） |
| Node 依赖 | 根目录 `npm install` + `plugins/boss/boss-cli` 的 `npm install` |
| 浏览器 | playwright chromium（Linux `~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`；Windows `%LOCALAPPDATA%\ms-playwright\chromium-*\chrome-win64\chrome.exe`；也可 `CHROME_PATH` 指定） |
| 技能检索 | `sgrep`（`cargo install --git https://github.com/context-dot-dev/sgrep --locked`）+ potion-code-16M-v2 / potion-base-8M 模型（hf-mirror 失败自动走 ModelScope） |
| 基准数据 | O*NET 31.1 离线 CSV（`node scripts/fetch-onet.mjs` → `server/data/onet/`） |
| 构建 & 数据 | `npm run build`；没有 `server/data/db.json` 时 `npm run reset` 用租户种子初始化 |
| 数据库 | 默认是 JSON 文件 `server/data/db.json`（无需安装）；Neo4j 可选：`--with-neo4j` / `-WithNeo4j` 起 docker `sg-neo4j`（neo4j / skillgraph），再到「系统 → 插件 → neo4j」配 uri/user/password/database |

> 初始脚本新装的 `pdftotext` / Python 要重启服务进程才会生效（PATH 是进程启动时继承的）。

> 需要 Node ≥ 20（建议 22/24）。LLM 在「系统 → 模型配置」里配（也可用环境变量），BOSS 极验打码用 `TTSHITU_USER/TTSHITU_PASS`。

```bash
npm install            # 安装依赖
npm run dev            # 开发：后端 :19090 + Vite :5173（/api 代理到后端）
# 或生产构建
npm run build          # 构建前端到 dist/
npm start              # 启动服务 http://localhost:19090（同时托管 dist）
npm test               # 单元测试（matching + API）
npm run reset          # 重置当前租户数据（db ← server/data/tenants/<tenant>/）
npm run onet:fetch     # 下载 O*NET 31.1 离线数据库 CSV → server/data/onet/（约 35MB）
```

访问：<http://localhost:19090>（宿主机对外为 `http://<host>:19090`）。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `19090` | 服务端口（绑定 0.0.0.0） |
| `SKILLGRAPH_DB` | `server/data/db.json` | 数据文件路径 |
| `ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_MODEL` | — | AI「项目 → 技能需求」拆解用的 Anthropic 兼容接口；不配置时自动降级为规则 |
| `SKILLGRAPH_AI_DISABLED` | — | 设为 `1` 强制走规则（测试用） |

## 登录与首次使用

- 系统需要登录：`/login`（用户名 + 密码）；登录后接口用 `Authorization: Bearer <token>` 鉴权（账号/会话存 `store.data.users` / `sessions`）
- 预置账号（`server/data/tenants/<tenant>/users.json`；首次加载时把明文 password 转成 scrypt hash）。
  - `qianxin` 运行时（可重置）：admin / manager / hrbp / coe（密码 = 账号名 + `123`，如 `manager123`）+ 自助注册的 employee（`zhangsan`）；管理员 admin 的权限是 `*`（全部）
  - `demo` 示例公司的演示账号：

| 账号 | 密码 | 角色 |
|---|---|---|
| admin | admin123 | 管理员 |
| manager | manager123 | 主管 |
| hrbp | hrbp123 | HRBP |
| coe | coe123 | COE / HR |
| employee | employee123 | 员工（关联 张三） |

- 普通用户可在登录页**自助注册**（`role = employee`）
- **首次登录问卷**：普通用户登录后若还没有关联人员档案（`personId` 为空）→ 强制跳 `/onboarding` 填「姓名 / 岗位 / 职级 P·T / 团队 / 邮箱 / 简历（可选）」→ 创建自己的档案并关联账号 → 进入「我的档案」
- **管理员**不填问卷：首页提示去「系统 → 插件」安装 / 配置数据源插件
- 退出登录后 token 作废；`/api/bootstrap` 不返回 `users / sessions / pluginConfig`

## 页面

| 路由 | 页面 | 说明 |
|---|---|---|
| `/login` | 登录 | 用户名 / 密码（+ 普通用户自助注册） |
| `/onboarding` | 初始化问卷 | 首次登录（普通用户没有档案时）创建自己的档案 |
| `/overview` | 概览 | KPI、证据来源、**数据 → 应用链路**、绩效闭环进度、待确认证据、项目、岗位缺口 |
| `/profile` | 我的档案 | Tab：技能档案（雷达 / 技能树 / 证据链）+ 职业兴趣（O*NET RIASEC 30 题，只存一份结果） |
| `/team` | 团队 | Tab：技能地图 / 技能图谱 |
| `/staffing` | 排兵布阵 | **项目 CRUD**、技能需求编辑（增删改）、**AI 拆解项目 → 技能需求**、候选匹配、组队、缺口、一键推荐 |
| `/performance` | 绩效闭环 | 目标制定 / 过程管理 / 考核 / 复盘；AI 技能证据确认/驳回；新增过程记录；保存复盘 |
| `/jobs` | 职位与技能 | Tab：**岗位**（岗位 → 技能要求 → 在岗人 → 覆盖/缺口）、**JD 洞察**（BOSS 登录 → 拉取 JD → 每条 JD 拆技能 → 分析 → 一键合入词典/岗位矩阵）、技能词典、任职资格 |
| `/system` | 系统 | Tab：插件（安装 / 配置）、**模型配置**（LLM baseUrl / API Key / model，admin）、审计日志（含角色权限矩阵 + 指标，admin / COE） |

旧路由自动重定向：`/heatmap`→`/team?tab=heatmap`、`/graph`→`/team?tab=graph`、`/dictionary`→`/jobs?tab=dictionary`、`/grade`→`/jobs?tab=grade`、`/interest`→`/profile?tab=interest`、`/plugins`→`/system?tab=plugins`、`/audit`→`/system?tab=audit`

## 插件体系（数据源接入）

引擎不认识任何具体系统；**每家公司 = 一组插件**。标准（清单字段 / entry / 产物契约 / 新增步骤）见 [`plugins/README.md`](./plugins/README.md)。

| 插件 | kind | 适用 | 入口 | 产物 |
|---|---|---|---|---|
| `tengyun` | collector | 示例公司 | agent（工时 MCP） | `tengyun.json` |
| `jixiao` | collector | 示例公司 | agent（jixiao CLI） | `jixiao.json` |
| `wiki` | collector | 示例公司 | agent（wiki MCP） | `wiki.json` |
| `git` | collector | 通用 | script（`collect_git.mjs`） | `git.json` |
| `resume` | collector | 通用 | script（`parse_resume.py`） | `resume.json` |
| `boss` | jd | 通用 | 登录态接口（`boss-cli` / `bosslogin`） | JD 拉取 → `store.data.jds` |
| `onet` | reference | 通用 | — | `server/data/onet` |

- 租户装哪些：`server/data/tenants/<tenant>/plugins.json` → `{ "installed": ["tengyun", "jixiao", ...] }`
  - 示例公司默认：`tengyun` `jixiao` `wiki` `git` `resume` `boss` `onet`
  - demo 默认：`git` `resume` `boss` `onet`
- 其他公司：`cp -r plugins/_template plugins/<id>` → 填 `plugin.json` / 实现采集 → 加进 `plugins.json`（或管理员在「插件」页安装）
- API：`GET /api/plugins`、`POST /api/plugins/:id/install`（管理员，执行安装动作并加入已安装）、`PUT /api/plugins`（管理员，`{installed:[...]}` 卸载）、`PUT /api/plugins/:id/config`（管理员，`{values:{key:value}}`）
- **安装**：点「安装」→ 服务端执行插件 `install` 命令（如 `onet` 下载 O*NET 到默认目录 `server/data/onet`）；没有 install 动作的插件安装=启用；安装后概览「数据源插件」会出现
- **全局参数**：只放地址类（tengyun/wiki 的 `mcpServer`、jixiao 的 `baseUrl`），存运行时表 `store.data.pluginConfig`
- **个人凭据**：每个用户在「我的档案 → 采集配置」填自己的 token（`people[].creds`：`gitToken / jixiaoToken / tengyunToken / wikiToken / bossPhone`，`PUT /api/me/creds`，只本人可见）；简历、repo、邮箱也在 people 表；O*NET 默认目录不配置
- 新插件不要改引擎代码

### BOSS 直聘 JD 插件（`plugins/boss`）

`boss` 是一个 `jd` 类插件，内含 `boss-cli/`（登录态 / 搜索 / 详情 / `--template` 归一化输出）、`chrome-extensions/keep-debug/`（防反调试扩展）、`har-capture/`（CDP 抓 HAR）。详见 [`plugins/boss/README.md`](./plugins/boss/README.md) 与 [`plugins/boss/boss-cli/README.md`](./plugins/boss/boss-cli/README.md)。

- 应用内用法：JD 洞察 → BOSS 扫码/短信登录 → 输关键词「拉取 JD」→「分析 JD」（每条 JD 拆技能 + 岗位需求）→「一键合入」
- `boss-jobs.json` 导入入口已移除（登录态直接拉取即可）；`boss-cli` 的 `--template` 仍可在 CLI 侧离线使用，但应用不再提供导入入口

## 角色分工：用户端 / 管理端

左侧栏可切换角色；角色决定 **可见页面**（导航 + 路由守卫）与 **可写权限**（服务端校验）。

| 端 | 角色 | 默认页 | 可见页面 | 能写的操作 |
|---|---|---|---|---|
| 用户端 | 员工 employee | 我的档案 | 我的档案 / 概览 / 团队 / 绩效闭环 / 职位与技能 | 确认/驳回自己的 AI 证据；绩效过程记录 / 复盘；保存职业兴趣结果 |
| 管理端 | 主管 / 项目负责人 manager | 概览 | 概览 / 我的档案 / 团队 / 排兵布阵 / 绩效闭环 / 职位与技能 | 项目 / 需求 / 组队 / AI 拆解、绩效过程/复盘、确认证据 |
| 管理端 | HRBP hrbp | 概览 | 概览 / 我的档案 / 团队 / 绩效闭环 / 职位与技能 | 绩效过程/复盘、确认证据、**岗位技能矩阵（role:write）** |
| 管理端 | COE / HR coe | 概览 | 概览 / 我的档案 / 团队 / 职位与技能 / **系统** | 技能词典 CRUD、人员技能等级、岗位技能矩阵、审计查看 |
| 管理端 | 管理员 admin | 概览 | 全部 7 页 | 全部（含系统：审计日志、导出/导入、重置、插件安装/配置） |

- 用户端（员工）：登录后默认进「我的档案」，可看页面由 `pages` 限制；
- 管理端（主管/HR）：主管进「排兵布阵」「绩效闭环」；COE 走「职位与技能 → 技能词典」与「系统 → 审计日志」；管理员进「系统」。

## 后端 API

统一响应：成功 `{ ok: true, data }`，失败 `{ ok: false, error: { code, message } }`。
鉴权：登录后带 `Authorization: Bearer <token>`（`/api/health`、`/api/auth/login`、`/api/auth/register` 公开）；接口按登录用户的角色做 RBAC 校验，越权 403，未登录 401。

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/health` | — | 健康检查（公开） |
| POST | `/api/auth/register` | — | 注册普通用户（role=employee），返回 token（公开） |
| POST | `/api/auth/login` | — | 登录，返回 `{ token, user }`（公开） |
| POST | `/api/auth/logout` | 登录 | 退出（token 作废） |
| GET | `/api/auth/me` | 登录 | 当前用户 |
| POST | `/api/onboarding` | 登录（无档案） | 首次登录问卷：创建自己的档案并关联账号（已关联 → 409） |
| POST | `/api/interest/result` | 登录 | 保存职业兴趣结果（只存一份 `interestResult`） |
| POST | `/api/boss/jd/search` | `skill:write` | 用 BOSS 登录态按关键词搜 JD（BOSS 搜索接口）→ 自动入 `jds`（前 10 条带详情 description） |
| POST | `/api/jd/analyze` | `skill:write` | 分析 JD → 技能 + 岗位要求；**配了 LLM（系统 → 模型配置）走 AI 分析**（返回 `mode: llm`），未配/失败降级规则（`mode: rule`） |
| POST | `/api/jd/apply` | `skill:write` | 一键合入：词典 skills + 岗位 roles + 岗位矩阵 roleReqs（可带上一步分析结果 `{analysis}`） |
| GET | `/api/settings/llm` | `*` | 读 LLM 配置（仅 admin） |
| PUT | `/api/settings/llm` | `*` | 保存 `{baseUrl, apiKey, model}`（仅 admin；不传 apiKey 保留原值） |
| PUT | `/api/me/creds` | 登录（本人） | 保存个人采集配置（`tengyunMcpUrl`/`wikiMcpUrl`/`jiraMcpUrl`/`gitToken`/`jixiaoToken`/`bossPhone`）；保存后**自动采集**工时系统 + Wiki |
| POST | `/api/me/collect` | 登录（本人） | 手动重新采集：工时系统 / wiki（MCP）+ GitLab（gitToken）+ Jira（jiraMcpUrl） |
| POST | `/api/boss/qr` | `skill:write` | BOSS 扫码登录（招聘 JD 数据源，COE / 管理员）：服务端 Xvfb+Chrome 打开登录页 → 返回二维码（dataURL） |
| GET | `/api/boss/qr/status` | `skill:write` | 轮询扫码结果；成功后 cookies+token 存全局 `store.data.bossSession` |
| POST | `/api/boss/qr/cancel` | `skill:write` | 取消扫码/短信登录（关掉 Chrome） |
| POST | `/api/boss/sms/send` | `skill:write` | BOSS 手机号登录第 1 步：填手机号→发送验证码→自动过极验（ttshitu 解滑块/点选） |
| POST | `/api/boss/sms/verify` | `skill:write` | BOSS 手机号登录第 2 步：填验证码→登录→存全局 `bossSession` |
| GET | `/api/bootstrap` | — | 数据（含 `rbacRoles`）；`people` 按角色裁剪（见「数据可见性」） |
| GET | `/api/audits?limit=50` | `audit:read` | 审计日志（admin / COE·HR） |
| POST | `/api/skills` | `skill:write` | 新增技能 |
| PUT | `/api/skills/:id` | `skill:write` | 编辑技能 |
| DELETE | `/api/skills/:id` | `skill:write` | 删除技能（被引用 → 409） |
| POST | `/api/projects` | `project:write` | 新建项目 |
| PUT | `/api/projects/:id` | `project:write` | 编辑项目（名称/状态/描述） |
| DELETE | `/api/projects/:id` | `project:write` | 删除项目 |
| PUT | `/api/projects/:id/needs` | `project:write` | 保存技能需求（校验：技能存在、不重复、L1–L5、人数 1–9） |
| PUT | `/api/projects/:id/team` | `project:write` | 保存组队 |
| POST | `/api/projects/:id/ai-suggest` | `project:write` | **AI 拆解项目 → 技能需求**（LLM 失败降级规则） |
| PUT | `/api/people/:pid/skills/:sid` | `people:write` | 调整成员技能等级/状态（level=0 删除） |
| POST | `/api/staffing/match` | `project:write` | 服务端匹配：候选排序 + 缺口 |
| POST | `/api/staffing/auto` | `project:write` | 一键推荐组队 |
| PUT | `/api/roles/:rid/reqs` | `role:write` | 保存岗位技能矩阵（M2：HRBP / COE） |
| POST | `/api/performance/suggestions/:id/confirm` | `suggest:confirm` | 确认 AI 技能证据（回写档案证据） |
| POST | `/api/performance/suggestions/:id/reject` | `suggest:confirm` | 驳回 |
| POST | `/api/performance/checkins` | `perf:write` | 新增过程记录 |
| PUT | `/api/performance/retro` | `perf:write` | 保存复盘记录 |
| POST | `/api/admin/reset` | `*` | 重置演示数据 |
| GET | `/api/export` | `*` | 导出全部数据（仅管理员） |

### 角色权限

| 角色 | 权限 |
|---|---|
| 管理员 admin | `*` |
| 主管 / 项目负责人 manager | `project:write`, `suggest:confirm`, `perf:write` |
| COE / HR coe | `skill:write`, `people:write`, `role:write`, `audit:read` |
| HRBP hrbp | `perf:write`, `suggest:confirm`, `role:write` |
| 员工 employee | `suggest:confirm`, `perf:write`（只读其余） |

权限按登录账号的角色校验（服务端强制）；角色切换 = 换账号登录。

### 数据可见性（按角色裁剪）

`GET /api/bootstrap` 的 `people` 按角色裁剪（`server/visibility.js`），对应需求「隐私与合规：员工本人可见全量，直接主管只看到技能和负荷，同事只能看到技能标签」：

| 视角 | 可见内容 |
|---|---|
| 本人（登录用户关联的 `personId`） | 全量（技能 + 证据原文 + 职级 + 负荷 + 测评 + 简历） |
| admin / COE / HRBP | 全量 |
| manager（直接主管） | 别人：技能（等级 + 状态）+ 负荷；无证据原文 / 职级 / 测评 |
| employee（同事） | 别人：只有技能标签（等级 + 状态）；无证据 / 负荷 / 职级 / 测评 |

- `people[].projects` 保留（技能图谱「人—项目」边全员可见）
- 「我的技能档案」：employee 不显示「切换人物」；无证据时显示「🔒 无证据可见」，不再回退假数据
- `riasec` 保存：本人或 `people:write`（HR / 管理员可代保存）
- 审计日志页（admin / COE）另有「角色权限矩阵」（读 `ROLE_DEFS`）+「使用与效果指标」

## AI 拆解（项目 → 技能需求）

`POST /api/projects/:id/ai-suggest`：

1. 取项目 `name` + `description`，把技能词典（29 个技能 id/名称/类别/定义）一起放入 prompt；
2. 调 Anthropic 兼容接口（默认 `ANTHROPIC_MODEL=k2.6`），要求只输出 JSON：
   `{"suggestions":[{"skill":"SEC02","min":4,"count":2,"reason":"…","confidence":0.99}]}`
3. 服务端 `normalizeSuggestions` 校验：`skill` 必须在词典中、去重、`min`/`count` 限幅、按置信度排序；
4. 未配置 LLM / 调用失败 / `SKILLGRAPH_AI_DISABLED=1` → 降级为关键词规则 `ruleSuggest`（`mode: "rule"`）；
5. 前端展示结果，由项目负责人点「加入需求」确认后才写入需求表（不自动落库）。

### 词典外技能候选（AI 拆解）

- AI 的 `suggestions` **只允许词典内技能 id**（才能进入需求、参与匹配）；
- 模型认为项目需要但词典里没有的能力 → `newSkills` → 服务端归一化为 `newSkillCandidates`；
- 前端显示「词典外候选」→「提交 COE 审核」→ `POST /api/skill-candidates`（manager 可提交）；
- COE / HR 在「技能词典」页顶部审核：填定义 → 通过并入库（成为正式技能）/ 忽略；
- 新技能刚入库时员工都没有 → 匹配为 0、显示为**缺口**（正常），走培训 / 招聘 / 降低等级 / 相邻技能替代，不伪造员工标签。

## 数据与持久化

- 数据按 **租户（tenant）** 模块化：`server/data/tenants/<tenant>/`：
  `tenant.json`（公司/组织/考核期）、`dictionary.json`（技能词典）、`roles.json`（岗位与矩阵）、
  `grade-standards.json`（职级标准）、`evidence-sources.json`（证据源）、`people.json` / `projects.json` / `perf.json`。
  默认租户 `qianxin`；`SKILLGRAPH_TENANT=demo` 可切到通用模板（`server/data/tenants/demo/`）。
- `server/data/db.json`：运行时数据，启动时自动从 seed 生成；写操作原子落盘（tmp + rename）。
- 重置：`npm run reset` 或 `POST /api/admin/reset`，或页面「审计日志 → 重置演示数据」。

## 目录结构

```
skill-graph/
├── server/            # Express API
│   ├── app.js         # 路由 + 校验 + 权限 + 错误处理
│   ├── matching.js    # 匹配度 / 负荷惩罚 / 缺口 / 一键推荐（纯函数）
│   ├── ai.js          # AI 拆解 + 规则降级
│   ├── onet.js        # O*NET 离线数据读取（search / occupation / interest / refs）
│   ├── plugins.js     # 插件注册表（扫描 plugins/*/plugin.json + 租户安装列表）
│   ├── resume.js      # 简历解析（PDF/DOCX/TXT/MD → 技能证据）
│   ├── interest.js    # RIASEC 兴趣测评算分
│   ├── permissions.js # RBAC
│   ├── store.js       # JSON 存储（原子写 + 审计）
│   ├── seed.js / tenant.js / index.js
│   └── data/          # tenants/<tenant>/*.json（租户数据） + db.json（运行时） + onet/*.csv
├── src/               # Vue 3 前端（views / graph.js / helpers.js / api.js / store.js / router.js）
├── plugins/           # ★ 数据源插件（标准见 plugins/README.md）
│   ├── _template/     # 新插件模板
│   ├── tengyun/ jixiao/ wiki/       # 示例公司（collector · agent）
│   ├── git/ resume/   # 通用（collector · script）
│   ├── boss/          # BOSS 直聘 JD（jd · script；内含 boss-cli / chrome-extensions / har-capture）
│   └── onet/          # O*NET 31.1 离线基准（reference）
├── skills/            # resume-review：简历评审（技能/等级/画像，server/resume.js 的提示词来源）；skillgraph-collect：AI Agent 一句话采集编排
├── scripts/           # fetch-onet.mjs 等
├── tests/             # node:test（matching + API + tenants + onet + plugins）
├── docs/              # 架构图 / 甘特图 HTML
├── legacy-prototype/  # 第一版单文件原型（归档）
└── dist/              # Vite 构建产物（npm run build 生成）
```

## 测试

```bash
npm test
# ✔ matching（6）：matchPerson / 负荷惩罚 / rank / gaps / autoPick
# ✔ API（11）：bootstrap / 权限 403 / 需求校验 / AI 降级 / 建议确认幂等 / retro / 技能删除保护 / 审计 / 初始化用户 / 职业兴趣测评 / 插件
# ✔ tenants（2）：多租户加载与分模块
# ✔ onet（5）：离线 O*NET 31.1 加载 / 职业 / 兴趣码 / refs / CSV 解析
# ✔ plugins（2）：插件清单扫描 / 租户安装列表
```

## 说明

- 数据为演示数据（本人数据来自简历 + 绩效 HAR 快照 + 工时快照 + Git 提交统计 + Wiki MCP），其余成员为化名。
- 前端与服务端使用同一套匹配公式；以服务端 `/api/staffing/match` 为准。
- 登录：本地账号（`users.json` 种子 + 自助注册），`Authorization: Bearer <token>` 会话；生产接入公司统一登录后把 `req.account` 换为 SSO 会话用户即可。

## 技能词典来源与校验（O*NET）

- 每个技能带 `refs`（定义依据）与 `verified` / `verifiedAt`（校验状态）。
- O*NET OnLine（美国劳工部，公开数据）可引用的部分：
  - 职业映射：后端 15-1252 Software Developers；测试 15-1253 QA Analysts and Testers；
    安全研究 15-1212 Information Security Analysts；运维 15-1244 Network and Computer Systems Administrators；
    系统分析 15-1211 Computer Systems Analysts；项目管理 13-1082 Project Management Specialists；
    IT 管理 11-3021 Computer and Information Systems Managers
  - 要素：Tasks、Knowledge、Skills、Technology Skills（如 15-1252 含 Kubernetes / GitLab / Python）、Work Activities
- 局限：O*NET 是**职业级（SOC）**数据，没有云安全态势 / 等保 / K8s 安全这类中文细粒度技能定义，也没有技术技能的 L1–L5 等级描述。
- 所以采用「**O*NET 职业级基准 + 内部证据（Wiki / 绩效 / JD / 简历）**」双来源，`refs` 里记录每一条引用的要素与链接。
- `verified` 为交叉校验标记（2026-12-28），后续由 COE/HR 复审。

## 职级（P/T）与技能等级的关系（草案）

- 依据：示例职级标准：能力项评分 A/B/C ↔ P4/P3/P2，职级档位（P/T）与评委对应（示例数据）。
- 员工数据：`people[].gradeP / gradeT`（如张三 P3 / T7）；档案页显示「职级 P3 / T7 · 期望 L3」。
- 用途：作为**期望线**（差距分析）与**认证门槛**参考；**不直接覆盖**技能等级（技能仍需证据 + 上级/评委确认）。
- 草案映射：C(P2)≈L2、B(P3)≈L3、A(P4)≈L4；T1–T6→L1–L2、T7–T8→L3、T9–T10→L4、T11+→L5（需 COE 确认）。

## 技能等级行为描述（按技能定制）

- 29 个技能每个都有 5 条 `levels`（L1–L5，可观察行为描述），口径参照公司任职资格档位草案（L2≈C/P2、L3≈B/P3、L4≈A/P4）。
- 「技能词典 → 选技能」展示该技能自己的 L1–L5；未定制时回退 `meta.levels` 通用模板。

## 岗位技能矩阵 · 职级期望线

- 「任职资格」页新增「岗位技能矩阵 · 职级期望线」：6 类岗位 × 岗位基线（roleReqs）+ 职级期望线（C/P2→L2 · B/P3/T7→L3 · A/P4/T9→L4，草案）。


## 多租户：换一家公司 = 换一个 tenant 目录

引擎（代码）与公司无关；公司相关的一切数据都在 `server/data/tenants/<tenant>/`：

```
server/data/tenants/
├── qianxin/                  # 当前默认租户
│   ├── tenant.json           # 公司名 / 组织 / 考核期
│   ├── dictionary.json       # 技能词典（categories / levels / skills）
│   ├── roles.json            # 岗位 + 岗位技能矩阵
│   ├── grade-standards.json  # 职级标准（可选，可为空）
│   ├── evidence-sources.json # 证据源（绩效系统 / 工时系统 / Git / 知识库 / 简历）
│   ├── plugins.json          # 已安装插件（tengyun / jixiao / wiki / git / resume / boss / onet）
│   └── people.json / projects.json / perf.json
└── demo/                     # 通用模板（示例科技），验证换租户可跑
```

- 切换租户：`SKILLGRAPH_TENANT=demo npm start`（默认 `qianxin`）；db 文件随租户区分（`db.<tenant>.json`），`SKILLGRAPH_DB` 可覆盖。
- 新增公司：复制一个 tenant 目录 → 改 8 个 JSON（含 `plugins.json`）→ `SKILLGRAPH_TENANT=<id>` 启动，代码零改动；插件见 [plugins/README.md](./plugins/README.md)。
- 租户缺省文件（如无职级标准）有 fallback：`grade-standards.json` 可为空对象，页面自动不显示。

## 一键导出 / 一键导入全部数据

- 入口：**审计日志页**（管理端）→「导出全部数据（JSON）」「一键导入数据」（仅管理员可导入，其余角色 403）。
- `GET /api/export` → `{ format: "skillgraph-export-v1", exportedAt, meta, categories, levels, skills, roles, roleReqs, people, projects, perf, skillCandidates }`
- `POST /api/import`（admin）→ 接受上面这份 JSON，**整体替换**当前租户数据；服务端先校验引用（技能存在、roleReqs/people/projects 的 skill 引用有效），失败返回 400 + 具体错误。
- 使用流程：老环境「导出全部数据」→ 新环境（同一份代码）「一键导入数据」选择该 JSON → 确认覆盖 → 完成。
- 导入会保留审计并追加一条 `data.import` 记录；`audits` 本身不进导出文件。

## 个人数据采集 Skill（一句话）

仓库内 `skills/skillgraph-collect/`（已同步到 `~/.qagent/skills/skillgraph-collect/`）：

- 按租户 `server/data/tenants/<tenant>/plugins.json` 的已装插件逐个采集（`plugins/<id>/README.md` 有每个插件的步骤）

- 用户一句「采集我的技能图谱数据」→ Agent 调 5 路数据：**工时 MCP**（工时/任务/项目）、**jixiao CLI**（绩效）、**wiki MCP**（文章）、`collect_git.mjs`（Git 提交）、`parse_resume.py`（PDF 简历）
- 汇总：`build_personal.mjs` → `personal-data.json` + `summary.md`
- 凭据只来自本机已配置（MCP 配置 / `~/.config/jixiao/auth` / 本地 git / 简历文件），skill 不索取、不保存、不打印任何 cookie/token

## 初始化用户（新员工问卷 · 系统侧）

- **我的技能档案** 页 → 「+ 初始化用户」（仅 COE / 管理员可见）→ 填：姓名、岗位（6 类）、职级 P/T、团队、负荷、邮箱，并**可选上传简历** → `POST /api/people` 创建档案。
- **简历导入**：支持 PDF / DOCX / TXT / MD（≤ 5MB）。服务端 `server/resume.js` 提文本 → 按技能名 + `KEYWORD_HINTS` 匹配 → 写入 `people[].skills` 的「简历」证据（level 2–3，status=pending）与 `people[].resume`，审计 `resume.import`。
- API：`POST /api/people` / `PUT /api/people/:id`（权限 `people:write`，COE 或管理员）；`role` 必须属于 `roles`，同名 409。
- 新员工的岗位 / 职级 / 团队等问卷字段在系统里填，skill（skillgraph-collect）不再提供问卷。

## 职业兴趣测评（O*NET / RIASEC）

- 页面：`/profile?tab=interest`（「我的档案 → 职业兴趣」）。30 题（R/I/A/S/E/C 各 5 题），1–5 分；答完「查看结果」→ 得分雷达 + RIASEC 前三代码 + 岗位方向匹配；结果「保存测评结果」→ 只存一份 `store.data.interestResult`。
- 数据：`server/data/interest.json`（题目 / 六维说明 / 岗位方向映射 `roleHints`，公司无关）；算分：`server/interest.js#scoreInterest`（每题 1–5 归一到 0–100）。
- API：`GET /api/bootstrap` 返回 `interest`（题目）与 `interestResult`（结果）；`POST /api/interest/result` 保存 `{scores, code, top}` 到 `interestResult`，审计 `interest.save`。
- 说明：RIASEC 只代表兴趣偏好（不是能力），岗位匹配按「岗位 ↔ 两个 RIASEC 维度的均值」做提示，最终安排仍以技能证据 + 上级/评委确认为准。
