---
spec_slug: onet-baseline
status: confirmed
date: 2026-12-30
---
# O*NET 接入设计 V2（技能锚点 + 岗位基线 + 兴趣匹配）

- 日期：2026-12-30
- 状态：待评审（V2：按「系统 / 论文有效增益」收窄）
- 相对 V1 的变更：
  - **砍**：职责模板（tasks）、`work_activities`、LLM 候选生成（`/api/onet/anchors/suggest` + `onetSuggest`）
  - **加**：兴趣测评 tab 的 `hasPlugin("onet")` 门控；岗位兴趣码 `roleHints` 改用 O*NET `career_interest_types` 推导
  - 接口 7 → 5 个

## 0. 为什么只做这些（价值取舍）

| 能力 | 系统谁用 | 论文撑哪句 | 判定 |
|---|---|---|---|
| 技能锚点（规则候选 → COE 确认 → `skill.refs`） | 词典 O*NET 出处 5 条 → 可覆盖技术栈 | §5.9「O*NET 锚点」、F1、表 6 | 做 |
| 岗位基线对照 + 一键合入 | COE 建岗位矩阵有外部参照、可采纳 | 表 6「岗位匹配」 | 做 |
| 兴趣测评插件门控 | 兑现「插件驱动界面」 | §5.10「没装 onet 就看不到职业兴趣测评」 | 做（补齐） |
| 岗位兴趣码改 O*NET 推导 | `roleHints` 不再手写 | 表 6「岗位匹配」有数据依据 | 做（补齐） |
| 职责模板 tasks / activities | 系统没有岗位说明书 / 写 JD 的消费点 | 论文没提 | **砍** |
| `work_activities` | 最泛（Getting Information 等），无消费 | 无 | **砍** |
| LLM 候选生成 | 对齐本就稀疏，规则同名 + 词表够 | 无 | **砍** |

> 已接受的经验规则：`tech` 的 L 换算（`Hot && In Demand → L2`，`Hot || In Demand → L1`）不是 O*NET 官方量表，文档与页面口径都写明「经验规则」。

## 背景

- 8 张 O*NET 31.1 CSV（约 35MB，CC BY 4.0）已在 `server/data/onet/`，读取层 `server/onet.js` 已实现但 `server/app.js` 未引用（只有 `tests/onet.test.js` 在用）。
- 系统里已用 O*NET 衍生内容的只有：RIASEC 兴趣测评（`server/data/interest.json`，`roleHints` 手写）与 5 条静态 `skill.refs`。
- 本次把 O*NET 真正接到运行时，作为**职业标准侧**参照（BOSS JD 洞察 = 市场侧，二者不互相替代）。

## 非目标（本次不做）

- 不改论文与交付文档（完成后如需同步另行处理）
- 不改 `interest.json` 的题目 / 维度 / 量表（只改 `roleHints` 的来源）
- 岗位→SOC 映射不做界面编辑（改常量）
- 不改 `skill.levels` 的 5 级描述文字
- 不改任何 JD / BOSS 流程与数据

## 1. 映射与基线算法

### 1.1 岗位 → O*NET 职业（静态 6 条）

常量 `ROLE_SOC`，写在 `server/onet.js`：

| roleId | 岗位 | SOC | O*NET 职业 |
|---|---|---|---|
| sec | 安全研究 | 15-1212.00 | Information Security Analysts |
| qa | 测试 | 15-1253.00 | Software Quality Assurance Analysts and Testers |
| frontend | 前端开发 | 15-1254.00 | Web Developers |
| backend | 后端开发 | 15-1252.00 | Software Developers |
| ops | 运维/交付 | 15-1244.00 | Network and Computer Systems Administrators |
| pm | 产品/项目管理 | 15-1299.09 | Information Technology Project Managers |

> 映射是近似（O*NET 没有「安全研究」「产品/项目管理」的精确对应）；pm 取 IT Project Managers（15-1299.09），比 Project Management Specialists（13-1082.00）更贴近 IT 语境。

### 1.2 对齐（O*NET 要素 ↔ 我方技能）

要素三类（`kind`）：
- `skill`：`essential_skills` + `transferable_skills` 合并（按 Element Name 合并 Importance/Level）
- `knowledge`：`knowledge.csv`
- `tech`：`software_skills.csv` 的 `Workplace Example`（带 Hot Technology / In Demand 标记）

**规则候选（不落盘，实时算）**：
- **tech 同名**：6 个 SOC 的 `tech` 条目中，`Workplace Example` 与 `skill.name` 或 `skill.aliases` 同名（忽略大小写）→ `{skillId, soc, element, kind:"tech", hot, demand, source:"rule"}`
  - 例：`Go` ↔ SK03 Golang（别名 Go）、`Kubernetes` ↔ SK44、`PostgreSQL` ↔ SK08
- **中文词表 `ZH_ELEMENT`**：中文技能名 → O*NET 要素英文名（写在 `server/onet.js`）：需求分析→`Systems Analysis`；技术方案→`Technology Design`；网络诊断→`Troubleshooting`；产品设计→`Design`；项目管理→`Management of Personnel Resources`。该 SOC 的 `skill` / `knowledge` 里有该要素即命中

**确认后才生效**：
- COE 点「确认」→ `POST /api/onet/anchors/confirm` → 写 `db.onetAlign`（唯一键 `skillId|soc|element|kind`）
- 同时写 `skill.refs`：`{t:"O*NET", text:"15-1252 Software Developers — Skills: Programming", url:"https://www.onetonline.org/link/summary/15-1252.00"}`
  - `text` 中 SOC 去 `.00` 尾缀（与现有 5 条 refs 一致）；`kind→label`：skill→`Skills`、knowledge→`Knowledge`、tech→`Technology`
- 审计 `onet.anchor.confirm`；重复确认同一条不重复写

**db 新增字段**：

```
onetAlign: [{ skillId, soc, element, kind, source, by, at }]   // 已确认，基线差异只认这份
```

### 1.3 基线换算与差异

**纳入基线的要素**（某岗位的 SOC）：
- `skill` / `knowledge`：`Importance ≥ 3.5`
- `tech`：`Hot || In Demand`，且（规则同名命中词典 或 已被 COE 确认对齐）

**L 级换算**
- `skill` / `knowledge`：`baseline = clamp(1, 5, round(Level / 7 * 5))`（Level 为 O*NET 0–7 量表；例 Programming 4.12 → L3、Systems Analysis 3.88 → L3）
- `tech`：`Hot && In Demand → 2`；`Hot || In Demand → 1`（经验规则）

**行结构（`items`）**

```
{ kind, element, importance, level, hot, demand, baseline,
  skillId, skill,   // 已确认对齐的我方技能；未对齐为 null
  ours,             // roleReqs[role] 当前等级；-1 = 未要求
  action }          // "add" | "raise" | "keep" | null（未对齐）
```

- 一个要素对齐多个技能 → 每个 `(element, skillId)` 一行；未对齐的要素给一行 `skillId=null, action=null`（只读展示）
- `ours` 未要求时按 0 比较：`0 → add`、`baseline > ours → raise`、否则 `keep`
- `diffs = items.filter(action === "add" || action === "raise")`

**合入（只升不降）**
- body `{skillIds: []}`；服务端按当前 `onetAlign` 重算 `baseline`（不信客户端传的等级）
- `newLevel = max(ours, baseline)`；`ours===0 → added`，`baseline>ours → raised`，否则 `skipped`
- 写 `roleReqs[roleId]`（新技能追加末尾），审计 `onet.baseline.apply`

### 1.4 岗位兴趣码改 O*NET 推导

- `GET /api/bootstrap` 里 `interest: loadInterest()` 改为：**已装 onet 插件时**用 `onetInterestCode(ROLE_SOC[rid]).code.split("")` 生成 `roleHints`（3 字母），覆盖 `interest.json` 里的手写 `roleHints`；未装时保持文件原值（回退）
- 推导结果（31.1 数据）：sec `CIR`、qa `ICR`、frontend `CIA`、backend `ICR`、ops `CRI`、pm `ECI`
- `Interest.vue` / `Profile.vue` 不改：它们只读 `roleHints` 数组，按「维度得分均值」算匹配分（3 字母时自动变 3 维均值）

## 2. 后端接口与数据

### 2.0 通用约定

- 全部 `/api/onet/*` 先检查 `(store.data.pluginInstalled || []).includes("onet")`，否则 400 `ONET_NOT_INSTALLED`
- 读接口：登录即可；写接口：`requirePerm("skill:write")`（COE / admin）
- 响应沿用 `ok(res, data)` / `fail(res, 400, "VALIDATION", msg)`，zod 校验入参
- `server/app.js` 顶部正式 `import` `server/onet.js`

### 2.1 接口表（5 个）

| 方法 | 路径 | 作用 | 权限 |
|---|---|---|---|
| GET | `/api/onet/overview` | 统计 + 6 岗位摘要 | 登录 |
| GET | `/api/onet/baseline/:roleId` | 基线表 `items` + `diffs` | 登录 |
| POST | `/api/onet/baseline/:roleId/apply` | 合入（只升不降） | skill:write |
| GET | `/api/onet/anchors` | `confirmed` + `candidates` | 登录 |
| POST | `/api/onet/anchors/confirm` | 确认对齐 → 写 `onetAlign` + `skill.refs` | skill:write |

### 2.2 关键响应结构

**`GET /api/onet/overview`**

```json
{
  "stats": { "occupations": 1016, "skills": 31850, "knowledge": 30030, "tech": 31821, "tasks": 18838 },
  "roles": [{ "id": "backend", "name": "后端开发", "soc": "15-1252.00", "title": "Software Developers", "diffs": 3 }],
  "align": { "confirmed": 5, "candidates": 25 }
}
```

- `stats` 为各表要素条数（skill 是 essential+transferable 合并后条数）；示例值是 31.1 数据实算，**运行时算，不得写死**
- `roles[].diffs` = 当前该岗位可合入的 `diffs.length`（未确认对齐时为 0）

**`GET /api/onet/baseline/:roleId`**

```json
{
  "role": { "id": "backend", "name": "后端开发" },
  "soc": { "code": "15-1252.00", "title": "Software Developers", "description": "..." },
  "items": [{ "kind": "skill", "element": "Programming", "importance": 4.0, "level": 4.12,
              "hot": false, "demand": false, "baseline": 3,
              "skillId": null, "skill": null, "ours": -1, "action": null }],
  "diffs": [{ "kind": "tech", "element": "Kubernetes", "importance": null, "level": null,
              "hot": true, "demand": true, "baseline": 2,
              "skillId": "SK44", "skill": "Kubernetes", "ours": -1, "action": "add" }]
}
```

- `roleId` 不在 `ROLE_SOC` → 400 `VALIDATION`「该岗位还没有 O*NET 映射」
- `diffs` = `items` 里 `action` 为 `add` / `raise` 的行（字段一致）
- `ours = -1` 表示 `roleReqs` 里没有该技能

**`POST /api/onet/baseline/:roleId/apply`**，body `{ "skillIds": ["SK44", "SK37"] }`

```json
{ "added": [{ "skillId": "SK44", "skill": "Kubernetes", "from": 0, "to": 2 }], "raised": [], "skipped": 1 }
```

- `skillIds` 必须是当前 `diffs` 里的技能，否则 400 `VALIDATION`
- 审计 `onet.baseline.apply`，detail 例：`backend 新增 1 / 提升 0：SK44 Kubernetes L2`

**`GET /api/onet/anchors`**

```json
{
  "confirmed": [{ "skillId": "SK05", "skill": "MySQL", "soc": "15-1252.00", "title": "Software Developers",
                  "element": "MySQL", "kind": "tech", "by": "coe", "at": "..." }],
  "candidates": [{ "skillId": "SK44", "skill": "Kubernetes", "soc": "15-1252.00", "title": "Software Developers",
                   "element": "Kubernetes", "kind": "tech", "hot": true, "demand": true, "source": "rule" }]
}
```

- `candidates` = 规则候选（实时算），剔除已确认的

**`POST /api/onet/anchors/confirm`**，body `{ "skillId": "SK44", "soc": "15-1252.00", "element": "Kubernetes", "kind": "tech", "source": "rule" }`

```json
{ "align": { "skillId": "SK44", "soc": "15-1252.00", "element": "Kubernetes", "kind": "tech", "source": "rule", "by": "coe", "at": "..." },
  "ref": { "t": "O*NET", "text": "15-1252 Software Developers — Technology: Kubernetes", "url": "https://www.onetonline.org/link/summary/15-1252.00" } }
```

- 校验：技能存在、`soc` 在 `ROLE_SOC` 里、`element` 在该 SOC 的对应 `kind` 集合里 → 否则 400 `VALIDATION`
- 审计 `onet.anchor.confirm`，detail 例：`SK44 Kubernetes ← 15-1252.00 · 技术：Kubernetes`

### 2.3 审计

| action | detail 示例 |
|---|---|
| `onet.baseline.apply` | `backend 新增 1 / 提升 0：SK44 Kubernetes L2` |
| `onet.anchor.confirm` | `SK44 Kubernetes ← 15-1252.00 · 技术：Kubernetes` |

### 2.4 变更文件清单

| 文件 | 变更 |
|---|---|
| `server/onet.js` | 新增 `ROLE_SOC`、`ZH_ELEMENT`、`elementLevel`（L 换算）、`roleBaseline`、`ruleAnchorCandidates` |
| `server/app.js` | import onet；5 个 `/api/onet/*` 路由；bootstrap 的 `interest.roleHints` 已装 onet 时改为 O*NET 推导 |
| `server/data/db.json` | 新增 `onetAlign: []`（首次写入时初始化） |
| `src/views/Onet.vue` | 新增页面 |
| `src/views/JobsSkills.vue` | 加 tab（`hasPlugin("onet")` 门控） |
| `src/views/ProfileHome.vue` | 「职业兴趣」tab 加 `hasPlugin("onet")` 门控 |
| `src/api.js` | 新增 5 个方法 |
| `tests/onet.test.js` | 补纯函数测试 |
| `tests/onet-api.test.js` | 新增接口测试 |

## 3. 前端

### 3.1 入口

- `JobsSkills.vue`：`TABS` 加 `...(hasPlugin("onet") ? [["onet", "O*NET 基准"]] : [])`，渲染 `<Onet v-else-if="tab === 'onet'" />`
- `ProfileHome.vue`：`TABS` 改 computed，「职业兴趣」只在 `hasPlugin("onet")` 时出现；无插件时 `tab` 回落 `profile`
- `src/api.js`：`onetOverview()`、`onetBaseline(roleId)`、`onetApplyBaseline(roleId, skillIds)`、`onetAnchors()`、`onetConfirmAnchor(body)`

### 3.2 Onet.vue 结构

1. **页头**：`O*NET 31.1 离线基准` + 统计条（occupations / skills / knowledge / tech / tasks）+ 署名「数据来源 O*NET 31.1 · CC BY 4.0」
2. **岗位选择**：6 个芯片（`安全研究 · 差异 3`），旁边显示 `15-1252.00 Software Developers`
3. **两个子 tab**（复用 `.tabs` 样式）：
   - **岗位基线**：表 `要素 | 类型 | 重要度/等级 | 基线 L | 对齐技能 | 我方 L | 动作`
     - 只有 `add` / `raise` 行带勾选框（默认全选）；`[合入所选（N）]` → 确认弹窗 → apply → toast `已合入：新增 N / 提升 M` → `store.load()` 刷新
     - 未对齐行 `对齐技能` 显示「未对齐」，无勾选框
   - **技能锚点候选**：表 `技能 | 候选锚点（SOC · 要素） | 来源（规则） | [确认]`；下方「已确认锚点」列表（含 by / at）
4. **权限**：`canSkill`（`skill:write`）控制 确认 / 合入 按钮；其他角色只读

### 3.3 失败与空态

- 接口报错 → `store.toast(e.message, "error")`
- 接口返回 `ONET_NOT_INSTALLED` → toast 提示去 系统 → 插件 安装

## 4. 测试（先写失败测试再实现）

- `tests/onet.test.js` 扩：
  - `ROLE_SOC` 6 个 SOC 都能 `onetOccupation` 取到
  - L 级换算：`round(level/7*5)` 与 1..5 截断
  - diff：`add` / `raise` / `keep` / 未对齐 null
  - apply 只升不降
  - 规则锚点：`MySQL`、`Kubernetes` 在 15-1252.00 命中
  - confirm 去重（同 `skillId|soc|element|kind` 不重复写 refs / onetAlign）
- 新增 `tests/onet-api.test.js`（照 `api.test.js` 的 demo 租户模式，demo 已装 onet）：
  - 未登录 401 / 非 COE 403
  - COE 走通 `overview → baseline → anchors → confirm → baseline（出现 diff）→ apply`
  - 未装 onet 的租户 → 400 `ONET_NOT_INSTALLED`
  - bootstrap 的 `interest.roleHints`：已装 onet 时 backend 为 3 字母（含 I、C、R）

## 5. 验收标准

| AC | 验收结果 |
|---|---|
| AC-001 | 装 onet 的租户：「职位与技能」出现「O*NET 基准」tab、「我的档案」出现「职业兴趣」tab；不装都不出现（接口 400 `ONET_NOT_INSTALLED`） |
| AC-002 | 6 个岗位都能列出基线（未对齐要素只读展示） |
| AC-003 | COE 确认一条锚点后：`skill.refs` 多一条 O*NET 记录、`onetAlign` 多一条、基线表出现对应 `add/raise` |
| AC-004 | 合入后 `roleReqs` 只升不降、审计多一条 `onet.baseline.apply` |
| AC-005 | 已装 onet 时 `roleHints` 为 O*NET 推导的 3 字母码（backend ICR 等），兴趣页「匹配的岗位方向」按 3 维均值算；未装回退文件原值 |
| AC-006 | `node --test` 全绿 |

> DFX：本功能为只读参考资料 + 少量写入，不涉及新增性能/安全/可靠性的 DFX 编号要求（复用既有 audit / requirePerm / zod 校验）。

## 6. 风险 / 待观察

- O*NET 的 `skill` / `knowledge` 偏通用软技能（Programming、Critical Thinking…），与我方 75 条技能词典（技术栈为主）对齐稀疏 → 基线主要靠 `tech` 同名命中；中文词表只给 5 条
- 同一 `tech` 条目在多个 SOC 都出现（Docker / Git 等）→ 候选锚点跨 SOC 重复，页面按技能聚合、COE 选一个确认
- `tech` 的 L 级（Hot && In Demand → L2）是经验规则，不是 O*NET 官方量表
- roleHints 改推导后，兴趣页「匹配方向」与旧手写值不完全一致（如 frontend：手写 A+I vs 推导 C+I+A）→ 论文截图如涉及需另行同步

