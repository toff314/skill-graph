# SkillGraph 技能标准 & 游戏化升级 · 需求与设计文档（PRD v0.1）

> 日期：2026-12-29 · 状态：待评审 · 仓库：`skill-graph`
>
> 一句话：把 SkillGraph 从「技能档案 + 绩效闭环」升级为 —— **以技能标准为底座、以插件为数据源、以游戏化为体验** 的员工技能成长平台。

---

## 1. 背景与问题

### 1.1 现状（证据）
- qianxin 词典 29 个技能（`SK01–SK29`）全靠关键词自动创建：`def` 是占位文字「xx（从…提取，待 COE 补充定义与 L1–L5）」，`verified:false`，没有 5 级描述
- 粒度和同义词混乱：`K8s`(SK05) 与 `Kubernetes`(SK16)、`Docker`(SK06) 与 `容器`(SK07) 并存
- 分类只剩 4 类（通用能力 / 云安全 / 后端 / 运维交付），7 类标准里缺前端 / 测试 / 产品·项目管理
- qianxin 的 `levels` 是 `[]`（清空后没补），L1–L5 等级定义在页面上为空
- 自动建技能绕过了候选池：`skillCandidates` 为空（demo 租户才有 `def + levels[5] + refs(O*NET) + verified` 的「标准版」词典）
- 职位评级标准（`gradeStandards`）被清空后没有来源 —— 它也是一类数据源，应插件化
- 技能等级只有 1–5 的粗粒度，没有分数 / 经验积累 / 成长过程；没有游戏化反馈

### 1.2 本次目标
1. 技能词典**标准化**（1+3+4）：字段齐全、补回等级定义、去重、AI 补定义与等级
2. **插件边界清晰**：每个插件拉什么、必采/可选、给谁用、哪一步用、AI 还是程序
3. **职位评级插件化**（`grade`）
4. **游戏化**：分数化 5 级 + 经验公式 + 领导养成 + 排兵布阵打 Boss + HRBP 战略视角 + 员工 RPG 技能树 + 成长历程（含 Neo4j 分析）
5. **界面游戏化** + **插件驱动显示**：装了/配了某插件才出现对应选项和按钮

### 1.3 非目标
- 不改登录 / 权限体系的主体（只在角色能力上扩展）
- 不引入新数据库：仍用 JSON store；Neo4j 仅作为可选的图分析插件
- 不改 BOSS 登录/采集的既有实现（只在边界表里说明）

---

## 2. 角色与游戏化定位

| 角色 | 游戏化定位 | 主页面 | 核心动作 |
|---|---|---|---|
| 普通员工 `employee` | **RPG 冒险者**（参考魔兽世界技能树） | 我的档案（技能树 / 经验条 / 成长历程） | 看技能点与经验条；自评（加一半）；上传简历；配采集；看技能树成长过程 |
| 主管 / 领导 `manager` | **养成（Trainer）** | 团队 | 给成员加技能点 / 评价（加另一半）；确认证据 |
| 项目管理者 `manager` | **排兵布阵（Boss 战）** | 排兵布阵 | 接项目 = 生成 Boss；摆棋子（组队）；算战力；开战；结项击杀 → 全员涨经验 |
| HRBP `hrbp` | **战略视角（指挥中心）** | 团队态势 / 战力排行 / 缺口 / 关系图 | 看全公司团队技能分布、战斗力、效率、技能缺口；Neo4j 关系分析 |
| COE / HR `coe` | **技能标准治理** | 职位与技能（词典 / 岗位矩阵 / 评级标准） | 审核技能候选、补 def/levels/aliases、去重、标记 verified、维护岗位技能矩阵 |
| 管理员 `admin` | 系统 | 系统（插件 / 模型 / 审计） | 安装配置插件、LLM 配置、导入导出 |

---

## 3. 技能标准（1+3+4）

### 3.1 技能字段标准（正式技能）

| 字段 | 含义 | 必填 | 来源 |
|---|---|---|---|
| `id` | `SK01` / `SEC01` / `BE01` 等 | 是 | 程序自增 |
| `name` | 唯一名称（规范名） | 是 | 人工 / AI 建议 |
| `aliases` | 别名 / 缩写（如 `Kubernetes` 的 `K8s`） | 否 | AI + 人工 |
| `cat` | 类别（7 类之一） | 是 | 程序规则 + 人工 |
| `def` | 一句话定义（≤60 字） | 是 | AI + COE 确认 |
| `levels` | 5 级行为描述数组（长度 5：L1→L5） | 是 | AI + COE 确认 |
| `refs` | 外部锚点（O*NET 职业/技能） | 否 | O*NET 插件 |
| `src` | 数据来源（JD / 工时系统 / Wiki / GitLab / 简历 / 人工） | 是 | 程序 |
| `verified` / `verifiedAt` | COE 是否确认过 | 是 | COE 操作 |
| `standardizedBy` / `standardizedAt` | AI 补全记录 | 否 | 程序 |

### 3.2 类别标准（固定 7 类）
`云安全` / `后端` / `前端` / `测试` / `运维交付` / `产品/项目管理` / `通用能力`
- `ensureStandards(d)` 在任何加载路径把 7 类补齐（空租户不再只剩 4 类）
- 关键词 → 类别的 `SKILL_CATEGORY_RULES` 只做**初判**，COE 可在词典页改

### 3.3 5 级 = 分数化（等级门槛）

| 等级 | 名称 | 分数区间 |
|---|---|---|
| L1 | 了解 | 1–19 |
| L2 | 熟练 | 20–39 |
| L3 | 精通 | 40–59 |
| L4 | 专家 | 60–79 |
| L5 | 引领 | 80–100 |

- 技能分 `score` ∈ [0,100]（1 位小数）；`level = levelOfScore(score)`（0 分 = 未掌握，不显示等级）
- `levels` 通用描述（`DEFAULT_LEVELS`）：
  - L1 了解：了解基本概念，能在指导下完成任务
  - L2 熟练：能独立完成任务
  - L3 精通：能负责模块设计、解决复杂问题
  - L4 专家：能主导架构、技术攻关、带教他人
  - L5 引领：公司 / 行业级影响力
- 每个技能自己的 `levels[5]` 是同一套门槛下的**行为化描述**

### 3.4 别名与去重
- 同义词组（首版）：`Kubernetes ↔ K8s`、`容器 ↔ Docker`、`Go ↔ Golang`
- `dedupeSkills(d)`：同组技能合并到规范名（更完整/更正式的一个）：
  - `aliases` 合并；`levels/def` 取有值的一方
  - 人员技能：等级取 max，证据合并去重
  - `roleReqs` / 项目 `need` / `skillCandidates` 里的引用一起改到规范 id
  - 被合并的技能从 `skills` 删除；返回合并报告

### 3.5 来源与治理
- 程序自动建的技能（JD / 简历 / 采集）先标 `verified:false`，并在 `src` 记录来源
- COE 审核确认 → `verified:true` + `verifiedAt`
- 后续版本：自动提取先进 `skillCandidates` 候选池，COE 通过后才入正式词典

### 3.6 现有 29 个技能的整理（一次性）
1. `ensureStandards`：补 7 类 + 补回 `levels` 通用定义
2. `dedupeSkills`：K8s→Kubernetes、Docker→容器（Go/Golang 如存在同理）
3. **AI 补全**：`POST /api/skills/standardize` → LLM 为每个技能生成 `{def, aliases, levels[5]}`（固定 JSON）；写入后 `verified:false`
4. COE 可在词典页逐条确认（`POST /api/skills/:id/verify`）

### 3.7 AI 固定 JSON 结构（技能标准补全）
```json
{"skills":[{"id":"SK01","def":"一句话定义","aliases":["别名"],"levels":["L1描述","L2描述","L3描述","L4描述","L5描述"]}]}
```
- 校验：`def` 去占位；`levels` 必须 5 条、每条 ≤40 字；`aliases` ≤4 个；未知 id 丢弃
- LLM 未配 / 失败 → 不覆盖原值（保持占位），返回 `mode:"rule"` 提示

---

## 4. 插件边界（谁拉什么、什么时候、给谁用）

### 4.1 总表

| 插件 | kind | 能力 (capabilities) | 必采 | 可选 | 产物 | 用在哪一步 | 谁触发 / 谁用 | 实现 |
|---|---|---|---|---|---|---|---|---|
| `tengyun` | collector | worklogs / tasks / projects | 近 90 天工时、任务、项目 | — | 工时数、项目 TOP、证据 | 技能证据 → XP（工时公式）、项目参与 | 本人（采集配置）/ 系统 | 程序（MCP） |
| `wiki` | collector | wiki | 我创建的文章 | — | 文章数、标题、证据 | 技能证据 → XP | 本人 | 程序（MCP） |
| `git` | collector | commits | 我的 GitLab 提交 | — | 推送数、项目、证据 | 技能证据 → XP | 本人 | 程序（GitLab API） |
| `jixiao` | collector | perf | 当前考核期指标 / 自评 | 过程记录、复盘（可选） | 绩效摘要 | 绩效闭环 + XP（绩效分） | 本人（token）/ 主管 | 程序（需零信任） |
| `resume` | collector | resume | 简历文本（上传时） | 无简历则跳过 | 技能 + 等级 + 证据 | onboarding 初始技能分 | 本人 / COE | 程序(文本提取) + **AI**(技能等级) |
| `boss` | jd | **jobs（搜索职位）** / **companies（搜索公司）** | 搜索职位（`jobs`） | 搜索公司（`companies`，可选） | JD 列表 / 公司列表 | 技能词典、岗位、岗位技能矩阵 | COE / 管理员（JD 洞察） | 程序(BOSS 接口 + 网关浏览器) + **AI**(JD 分析) |
| `onet` | reference | occupations / skills / interest | 离线基准（安装时下载） | — | O*NET 31.1 CSV | ①技能标准锚点 `refs` ②RIASEC 兴趣测评 ③岗位→O*NET 匹配 | 全员（基准） | 程序（离线 CSV） |
| `grade`（新） | reference | grade-standards | 职位评级标准（任职资格） | — | `grade-standards.json` | 职级 P/T ↔ 能力等级、安全序列能力项、`gradeExpect` 期望等级 | HRBP / COE 查看；系统读 | 程序（插件数据文件） |
| `neo4j`（新，可选） | graph | graph | — | 图数据库连接（可选安装） | 图投影 / Cypher | HRBP 关系分析、技能成长历程图 | HRBP / 管理员 | 程序（Cypher / 内存图降级） |

### 4.2 逐插件说明

#### `tengyun`（工时系统）
- 拉：`get_work_log_query`（近 90 天工时）、`get_tasks_recently_used`（最近任务）、`get_project_list_v2`（项目）
- 必采：工时 + 任务 + 项目（一次抓完，不做开关）
- 用于：①匹配技能 → 写「工时系统」证据；②XP 公式（工时）；③项目/人员关联
- 配置：`tengyunMcpUrl`（个人 creds）；全局只有 `mcpServer`（可选）

#### `wiki`（知识库）
- 拉：`confluence_search` `creator = currentUser()`，近 50 篇
- 用于：技能证据（标题 + 摘要命中）、XP（写作）
- 配置：`wikiMcpUrl`（个人 creds）

#### `git`（GitLab）
- 拉：个人 commits / pushes / 项目
- 用于：技能证据、XP（提交）
- 配置：`gitToken`（个人 creds）

#### `jixiao`（绩效）
- 拉：考核期指标、团队、自评
- 用于：绩效闭环页；XP（绩效分）
- 配置：`baseUrl`（全局，租户级）+ `jixiaoToken`（个人 creds）

#### `resume`（简历）
- 触发：onboarding / 「我的档案 → 上传 / 重新分析简历」
- 流程：程序提取文本（pdf/docx/txt/md）→ **AI** 分析技能与等级（固定 JSON：`{skills:[{name,level,evidence}]}`）→ 失败降级规则
- 用于：初始技能分（简历公式）、`refs` 证据

#### `boss`（BOSS 直聘）· JD 技能拆解（2026-12-29 加）
- `POST /api/jd/analyze` 现在分两步：① 先 `extractJdSkillsWithLlm` 给**每条 JD** 拆 6-15 个技能（AI 固定 JSON `{jobs:[{jobId,skills}]}`，失败降级规则关键词），写回 `j.skills`；② 再 `analyzeJdsWithLlm` 汇总技能频次 / 岗位要求
- 修了两个坑：`suggestProjectSkills` / `analyzeJdsWithLlm` 的 `max_tokens` 太小（k2.6 思考吃光 → 无文本 → 静默降级）；`ruleSuggest` 的 `KEYWORD_HINTS` 还是 demo 旧 id（SEC01…），对 qianxin 的 SK## 词典永远返回空 → 改为按词典技能名 / 别名匹配
- `normalizeSuggestions` 兼容 LLM 返回技能名称（自动映射到 id）

#### `boss`（BOSS 直聘）—— 两块数据
| 能力 | 接口 | 必选/可选 | 产物 | 用途 |
|---|---|---|---|---|
| `jobs` 搜索职位 | `/wapi/zpgeek/search/joblist.json` + `detail.json` | **必选**（核心） | JD 列表 | 技能词典、岗位、岗位技能矩阵 |
| `companies` 搜索公司 | `/wapi/zpgeek/autocomplete/company.json`（BOSS 联想接口，复用同一登录态 + code=37 网关校验） | **可选** | 公司列表 `{code, name}` → `store.data.companies` | 公司列表 / 公司画像（`POST /api/boss/company/search`，JD 洞察页「搜索公司」） |

- 登录：扫码或手机号验证码（COE/管理员，登录态全局 `bossSession`）
- 反爬：code=37 → `solveBossGateway` 浏览器解 `__zp_stoken__` 后重放
- AI 分析：`POST /api/jd/analyze` → LLM 输出 `{skills, roles}`（固定 JSON），失败降级规则
- 配置：无全局配置（登录态在服务端）

#### `onet`（O*NET 31.1 离线基准）
用于三处：
1. 技能词典的 **`refs` 锚点**（每条技能挂 1 个 O*NET 职业/Skills，如 `15-1212 Information Security Analysts`）
2. **RIASEC 职业兴趣测评**（30 题 + 兴趣码 + 方向匹配）
3. **岗位 → O*NET 职业匹配**（SOC 码 + 要素匹配）
不采集个人数据，`kind: reference`。

#### `grade`（职位评级 / 任职资格标准）—— 新增插件
- 数据：`plugins/grade/grade-standards.json`（《示例职级标准》摘录：`gradeBands` 职级 P/T ↔ L、`security` 能力项/贡献项、`pm`、`product`、`roleSeriesMap`）
- 装插件即加载到 `store.data.meta.gradeStandards` / `gradeBands` / `gradeNote`
- 用于：`gradeExpect`（职级 → 期望技能等级）、评级标准页

#### `neo4j`（可选图分析插件）
- 不装也能用主流程；装了可把 `人—技能—项目—团队` 投影成图，跑关系分析（见 §6.7）
- 配置：`uri`（http://host:7474）/ `user` / `password` / `database`（默认 neo4j；同库有业务数据时填业务库名，如 `cloudsec`）
- 节点统一 `SGPerson/SGSkill/SGProject/SGTeam` + `sg:true`，同步只删 `sg:true` 的节点，不动同库其它业务数据（如 cloudsec 的 CloudPolicy）

### 4.3 AI vs 程序 边界

| 步骤 | 谁 | 说明 | 失败降级 |
|---|---|---|---|
| 简历文本提取 | 程序 | `pdftotext` / docx xml 解析 | 报错 |
| 简历技能 + 等级 | **AI** | LLM 固定 JSON | 规则（关键词命中 → L2/L3） |
| JD 拉取 | 程序 | BOSS 接口 + 网关校验 | — |
| JD 分析（技能/岗位需求） | **AI** | LLM 固定 JSON | 规则 `analyzeJds` |
| 技能标准补全（def/levels/aliases） | **AI** | LLM 固定 JSON | 不覆盖，保持占位 |
| 项目 → 技能需求 | **AI** | `suggestProjectSkills` | 规则 `ruleSuggest` |
| 采集 → 命中技能 | 程序 | 名称 + `KEYWORD_HINTS` 匹配 | — |
| 技能打分 / 等级 / 战力 / Boss HP | 程序 | 公式（§6），确定性 | — |
| RIASEC 测评 | 程序 | O*NET 离线题库 | — |
| 职业/岗位匹配 | 程序 | 加权匹配 | — |

### 4.4 插件驱动界面（装了/配了才显示）

| 条件 | 前端表现 |
|---|---|
| 未装 `boss` | 「职位与技能 → JD 洞察」隐藏 |
| 未装 `onet` | 「我的档案 → 职业兴趣测评」隐藏 |
| 未装 `tengyun` | 采集配置里不显示「工时 MCP 地址」 |
| 未装 `wiki` | 不显示「Wiki MCP 地址」 |
| 未装 `git` | 不显示「Git Token」 |
| 未装 `jixiao` | 不显示「绩效 Token」、不显示绩效闭环入口 |
| 未装 `resume` | onboarding / 我的档案不显示「上传简历」 |
| 未装 `grade` | 「职位与技能 → 任职资格标准」隐藏 |
| 未装 `neo4j` | HRBP 关系图用内置 SVG 降级 |
| 装了插件但没配（缺 token/MCP） | 显示「未配置」提示 + 跳系统插件配置 |

### 4.5 采集时机
- **触发**：用户保存采集配置（`PUT /api/me/creds`）自动采集；手动「重新采集」；管理员可设周期（预留）
- **不自动轮询**（避免风控）；BOSS 只在管理员「拉取 JD」时请求

---

## 5. 游戏化机制与公式

### 5.1 技能分（0–100）与 5 级
`score = min(100, round(process + self + leader, 1))`
- `process`（过程分）：程序按 §5.2 汇总，**上限 80**
- `self`（自评）：本人在技能树上给自己加，**0–10**
- `leader`（领导评）：主管给成员加，**0–10**
- **个人一半、领导一半**：评价部分 `self + leader` 各 10 分（各占一半）
- `level = score>=80?5 : >=60?4 : >=40?3 : >=20?2 : >0?1 : 0`

### 5.2 过程分公式（每种数据一个公式，上限合计 80）

记号：`n(source)` = 该技能下 `ev` 里该来源的条数；`aiLevel` = 简历 AI 初评等级（1–5）

| # | 数据源 | 类型 | 公式 | 上限 |
|---|---|---|---|---|
| 0 | 简历（AI 初评） | AI | **等级 → 分数段中点**：L1 10 / L2 30 / L3 50 / L4 70 / L5 90（基准分，不再压到 20） | 90 |
| 1 | 工时 | 程序 | `min(10, 2 × n(工时系统))` | 10 |
| 2 | Wiki 文章 | 程序 | `min(5, 1.25 × n(Wiki))` | 5 |
| 3 | GitLab 提交 | 程序 | `min(5, 1.25 × n(GitLab))` | 5 |
| 4 | Jira（bug/issue） | 程序 | `min(5, 1.25 × n(Jira))` | 5 |
| 5 | 项目结项（Boss 击杀） | 程序 | `min(10, Σ pts)`（ps = 5 + 10 × 贡献占比） | 10 |
| — | 合计 | | `process = min(80, 简历基准分 + min(20, 证据增量))` | 80 |

> 备注：v1 用证据条数（采集时每技能每源落 1 条）；后续接入工时明细后可换成 `hours` 级公式（参数化，可调）。

### 5.2.1 采集数据 AI 分析（同简历思路，`server/collect.js`）
- 采集（工时 / Wiki 文章 / GitLab 提交 / Jira issue）→ **LLM 详细分析** `analyzeCollectedWithLlm`（固定 JSON：`{summary, skills:[{id,level,evidence:[{t,text}]}]}`），失败保留规则结果
- 写入：每个技能追加**具体证据**（引用工时内容 / 文章标题 / 提交信息 / issue KEY，不再是「命中：XX」）+ `collectLevel`（1–5）+ 数据画像 `person.collect.summary`
- 过程分基准改为 `max(简历等级, 采集等级)` 对应的分数段中点（L4 70 / L5 90）；证据增量仍 ≤20

### 5.3 领导养成
- 主管在「团队」可给成员每个技能 `leader` 分（0–10）并写一句评语
- 每次调整写审计 + 变化历史（用于成长曲线）

### 5.4 项目 = 打 Boss（排兵布阵）
- 项目 = Boss。**Boss 血量**：`HP = Σ_need (need.min × 20 × (need.count || 1))`
  - 例：P-CLOUD 需求 `[SEC01 L3×1, BE01 L3×2, SEC04 L2×1, QA01 L2×1]` → `60 + 120 + 40 + 40 = 260`
- **棋子战力**：对每个需求 `w = (need.min × 20 × count) / HP`；`personPower = Σ w × min(score(skill), 100)`（0–100）
- **队伍战力** `teamPower = Σ personPower`；`战斗比 R = teamPower / 100`
  - `R ≥ 1`：可击败 Boss；`R < 1`：显示缺口技能/等级
- **开战（结项）**：项目状态 → `已完成` → Boss 死亡 → 奖励：
  - 每成员 `exp = clamp(5 + 10 × personPower/100, 5, 15)`，按项目需求技能分配
  - 写 `xpEvents` + 各技能 `项目` 证据 → 过程分公式 #6 生效
- 排兵布阵页展示：Boss 血条、队伍战力条、每颗棋子的战力贡献

### 5.5 HRBP 战略视角
- **团队战力** = Σ 成员技能分 × 需求权重（或简单 Σ top 技能分 / 人数）
- **效率** = 完成项目数 / 团队规模 或 战力 / 人数（展示相对排名）
- **技能缺口** = 岗位技能矩阵 / 项目需求 − 团队现有 → 给出「补齐建议」（哪个技能、差多少人）
- **单点风险**：某技能只有 1 人掌握（`people` 中该技能分 ≥ 60 的人数 = 1）
- **关系分析（Neo4j）**：人—技能—项目—团队 图，找关键人 / 单点 / 团队分布

### 5.6 成长历程 & Neo4j
- 每次技能分变化写 `xpEvents`：`{id, at, personId, skillId, source, delta, reason, ref}`
- **时间线视图**：技能树上的「成长过程」（按时间回放技能分变化）
- **Neo4j 映射（可选）**：
  - 节点：`Person / Skill / Project / Team / Role`
  - 关系：`HAS_SKILL {score}`, `WORKED_ON {role}`, `REQUIRES {min}`, `MEMBER_OF`
  - 查询：团队技能分布、单点风险、技能-项目共现、成长曲线（按 `xpEvents` 时间序）
  - 未装 neo4j → 内存图 / SVG 降级

### 5.8 游戏化面板（已实现，`server/game.js`）
- **玩家等级**：总 XP = Σ 技能分；每 100 XP 升 1 级；称号：见习 / 熟练 / 资深 / 精英 / 传奇冒险者；顶部大经验条 + `Lv.N` 徽章
- **成就徽章（11 个）**：初来乍到 / 简历画像 / 数据连接者 / 技能探索者 / 专家之路(L4) / 大师之巅(L5) / Boss 首杀 / 知识输出者 / 工时达人 / 自评达人 / 被认可 —— 按数据实时解锁
- **任务（Quest，5 个）**：上传简历、完成一次采集、给 3 个技能自评、参加一次 Boss 战、凑齐 10 条过程证据 —— 带进度条
- **排行榜**：Overview「冒险者排行榜」按 XP 排名（🥇🥈🥉）；`GET /api/leaderboard`
- **技能树**：节点化（进度环 conic-gradient + 经验条 + L4 紫 / L5 金发光）「我的档案」
- 接口：`GET /api/people/:pid/game`、`GET /api/leaderboard`

### 5.7 界面组件（游戏化）
| 组件 | 用途 |
|---|---|
| 技能树（按类别分叉，节点 = 技能，节点亮度/高度 = 分数） | 员工 RPG 视图；点击看证据 |
| 经验条（XP bar，带等级徽章 L1–L5） | 每技能进度 + 总分 |
| 雷达图（已有，改为分数刻度） | 当前 vs 岗位要求 |
| Boss 血条 + 队伍战力条 | 排兵布阵 |
| 战力排行 / 团队热力图 | HRBP |
| 成长时间线（Timeline / 折线） | 技能成长过程 |
| 关系图（Neo4j 或 SVG） | HRBP 分析 |

---

## 6. 数据模型变更

```jsonc
// store.data
{
  "levels": [{ "n": 1, "name": "L1 了解", "desc": "...", "min": 1, "max": 19 }, ...],
  "categories": ["云安全", "后端", "前端", "测试", "运维交付", "产品/项目管理", "通用能力"],
  "skills": [{
    "id": "SK01", "name": "AI", "cat": "通用能力", "def": "...",
    "aliases": ["人工智能"], "levels": ["...", "...", "...", "...", "..."],
    "refs": [{ "t": "O*NET", "text": "...", "url": "..." }],
    "src": ["JD"], "verified": false, "verifiedAt": "",
    "standardizedBy": "llm", "standardizedAt": "2026-12-29"
  }],
  "people": [{
    "skills": {
      "SK01": { "level": 3, "score": 47.5, "self": 6, "leader": 8, "status": "pending",
                "ev": [{ "t": "简历", "d": "2026-12-29", "text": "..." }] }
    }
  }],
  "xpEvents": [{ "id": "X...", "at": "...", "personId": "p2", "skillId": "SK01",
                "source": "tengyun|wiki|git|jira|resume|project|self|leader|perf",
                "delta": 5, "reason": "..." }],
  "projects": [{ ..., "status": "进行中|已完成", "boss": { "hp": 260, "maxHp": 260, "killedAt": "" } }]
}
```

## 7. API（计划 / 已做）

| 接口 | 权限 | 说明 | 状态 |
|---|---|---|---|
| `POST /api/skills/dedupe` | `skill:write` | 同义词合并去重 | 本期 |
| `POST /api/skills/standardize` | `skill:write` | AI 补 def / aliases / levels[5] | 本期 |
| `POST /api/skills/:id/verify` | `skill:write` | COE 确认标准化（`verified:true`） | 本期 |
| `POST /api/skills/levels/ensure`（内部） | — | 补回 levels / 7 类 | 本期（加载时自动） |
| `POST /api/people/:pid/skills/:sid/rate` | `people:write`（领导/COE）/ 本人 self | 自评 / 领导评 0–10 | 本期 |
| `POST /api/projects/:id/boss/finish` | `project:write` | 项目结项 → Boss 击杀 → 发放经验 | 本期 |
| `GET /api/skills/xp?pid=` | 登录 | 计算后的技能分 + 过程明细 | 本期 |
| `GET /api/team/strategy` | `hrbp`/`coe`/`admin` | HRBP 战略视角数据 | 已做 |
| `GET /api/people/:pid/growth` | 本人 / manager / hrbp / coe / admin | 成长历程：`scoreHistory` + `xpEvents` | 已做 |
| `GET /api/graph/relations` | 登录 | 关系图数据（人—技能—项目—团队，内置降级） | 已做 |
| `POST /api/neo4j/sync` | `admin` | （可选插件 neo4j）把关系图同步到 Neo4j | 已做 |

---

## 8. 分阶段实施计划（拆细）

### P0 · 文档（本次）
- [x] 本 PRD（技能标准 / 插件边界 / 公式 / 分期）
- [x] `plugins/README.md` 补充边界表

### P1 · 技能标准（1+3+4）
- [x] `server/standards.js`：`DEFAULT_LEVELS`（含分数区间）、`DEFAULT_CATEGORIES`、`levelOfScore`、`ensureStandards`
- [x] `store.normalizeData` 调 `ensureStandards` → qianxin 补回 `levels` + 7 类
- [x] `dedupeSkills`：同义词组合并（K8s↔Kubernetes、Docker↔容器、Go↔Golang）
- [x] `POST /api/skills/dedupe`、`POST /api/skills/standardize`、`POST /api/skills/:id/verify`
- [x] `standardizeSkillsWithLlm`（固定 JSON：`{skills:[{id,def,aliases,levels[5]}]}`）
- [x] Dictionary.vue 展示 aliases / levels / verified + 按钮
- [x] 对 qianxin 现有 29 个技能跑一次去重 + AI 补全

### P2 · `grade` 职位评级插件
- [x] `plugins/grade/plugin.json` + `grade-standards.json`（恢复 qianxin 任职资格标准）
- [x] 插件安装 → 把数据加载到 `store.data.meta.gradeStandards/gradeBands/gradeNote`
- [x] 职位与技能 → 任职资格标准页有数据

### P3 · 游戏化核心（服务端）
- [x] `server/xp.js`：过程分公式、总分开方、`levelOfScore`、`scorePersonSkill`、`recalc`
- [x] 自评 / 领导评（`POST /api/people/:pid/skills/:sid/rate`），写 `xpEvents`
- [x] Boss 战：`bossStats(project)`（HP / 队伍战力 / 缺口）、`POST /api/projects/:id/boss/finish` 结项发经验
- [x] HRBP 战略数据：`teamStrategy(d)`（团队战力 / 效率 / 缺口 / 单点风险）

### P4 · 游戏化界面
- [x] 我的档案：技能分 / 等级徽章 / 经验条 + 技能树（按类别、分数高度）+ 自评/领导评入口
- [x] 排兵布阵：Boss 血条 + 队伍战力 + 结项「击杀 Boss」
- [x] 团队 / 概览：HRBP 战略视角（战力排行 / 缺口 / 单点风险）
- [x] 成长时间线：`scoreHistory` 快照 + `GET /api/people/:pid/growth` + 我的档案折线图（xpEvents 列表）

### P5 · 插件驱动显示 + Neo4j（可选）
- [x] 前端按 `installed` 隐藏对应入口/采集字段
- [x] Neo4j 可选插件：`plugins/neo4j`（kind=graph）+ `GET /api/graph/relations`（内置降级）+ `POST /api/neo4j/sync`（HTTP Transaction API）+ 战略视角「同步到 Neo4j」按钮

---

## 9. 验收标准

1. **技能标准**：qianxin 词典 = 7 类齐全、`levels` 有 5 条通用定义、每个技能有 `def` + 5 级描述（AI 生成）、无 K8s/Kubernetes 重复
2. **grade 插件**：系统 → 插件 里可安装 `grade`；安装后任职资格标准页显示数据
3. **分数化**：技能有 `score`（0–100）与等级（L1–L5 门槛 20/40/60/80）；「我的档案」显示经验条
4. **自评/领导评**：本人可给自己加 self（≤10），主管可给成员加 leader（≤10）
5. **Boss 战**：项目页显示 Boss HP / 队伍战力；结项后 Boss 死 + 成员获得经验（xpEvents 有记录）
6. **HRBP**：能看到团队战力排行、缺口、单点风险
7. **插件边界**：PRD §4 表覆盖 8 个插件 + 新 grade/neo4j，每个插件必采/可选、哪一步、谁用写清楚
8. **插件驱动显示**：卸掉 `boss` 后 JD 洞察入口消失（反之出现）

---

## 10. 待确认决策

| # | 问题 | 默认方案 |
|---|---|---|
| 1 | 「个人一半、领导一半」是否 = 自评 10 + 领导评 10？ | 是（§5.1） |
| 2 | 过程分公式中的系数（5/2.5/2.5…）是否要按实际数据再调？ | 先用 §5.2，可参数化 |
| 3 | Boss 战是否要「开战进度」分阶段扣血，还是结项一次性击杀？ | v1 一次性（结项 = 击杀） |
| 4 | 现有 29 个技能去重后如剩余名称有争议，是否要 COE 逐条确认？ | AI 补全后 `verified:false`，COE 点确认才 `verified:true` |
| 5 | Neo4j 是否本期就投入实现？ | 本期只做设计 + 降级（内存/SVG），下期实现 |
| 6 | `boss` 的 `companies` 能力是否本期拉通？ | 已拉通：`POST /api/boss/company/search` → autocomplete/company.json（按关键词搜公司） |
