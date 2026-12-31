# O*NET 接入（技能锚点 + 岗位基线 + 兴趣匹配）实现计划

> **给 agentic workers：** 本计划应交给具备代码实现、测试运行和仓库验证能力的执行上下文执行。请使用可见的 `workflow-plan-execute` 加载本计划；执行器可根据任务独立性在内部选择子代理、TDD、完成前验证等策略。本计划用 checkbox（`- [ ]`）追踪步骤。

**目标：** 把 O*NET 31.1 离线库接到 SkillGraph 运行时：技能锚点（COE 确认写 `skill.refs`）、岗位基线对照 + 一键合入 `roleReqs`、兴趣测评门控与岗位兴趣码由 O*NET 驱动。

**架构：** 读取层 `server/onet.js` 追加纯函数（`ROLE_SOC` / `ZH_ELEMENT` / `elementLevel` / `onetTotals` / `roleBaseline` / `applyBaseline` / `ruleAnchorCandidates`）；`server/app.js` 挂 5 个 `/api/onet/*` 路由，并把 bootstrap 的 `interest.roleHints` 在已装 onet 时换成 O*NET 推导；前端新增 `Onet.vue` 挂到 `JobsSkills.vue` 的「O*NET 基准」tab，`ProfileHome.vue` 的「职业兴趣」tab 加 `hasPlugin("onet")` 门控。

**技术栈：** Node ESM + Express 5 + zod 4；Vue 3 + Vite；`node:test`；数据 `server/data/db.json` + `server/data/onet/*.csv`。

**执行前提：** 用 Node ≥ 22。本机默认 `node` 是 16.20.2（`node --test tests/*.test.js` 的 glob 与全局 fetch 会失败，vite 7 也要求 ≥ 20.19）；先 `nvm use 22.22.0`，或把 `D:\Program Files\nodejs`（v24.14.0，已实测 `--test` 与 vite build 通过）放到 PATH 最前。下文所有 `node` / `npm` 命令均指 Node ≥ 22。注：任务 7/8/9 的 `node -e` 静态检查用 `require`，`-e` 默认按 CJS 求值，不受 `"type": "module"` 影响，不要改成 `import`。

**AC 覆盖：** AC-001、AC-002、AC-003、AC-004、AC-005、AC-006

**DFX 覆盖：** 无（Spec 已记录不适用依据：复用既有 audit / requirePerm / zod 校验）

**关键不变量：** 无（Spec 未定义 INV/CON 编号；工程红线见「来源与约束」）

---

## 来源与约束

- 规格：`.project/specs/onet-baseline/spec.md`（frontmatter `status: confirmed`）
- 上层意图：实现时必须同时遵守同目录 `spec.md`；本计划只负责执行拆分，不重新决定技术方案。
- 实现细化说明：在 spec §2.4 的文件清单之外，计划额外拆了 `onetTotals`（概览统计）与 `applyBaseline`（§1.3 只升不降合入）两个纯函数，属 spec 已要求行为的实现拆分。
- 口径偏差（相对 spec 字面，实现按此）：`diffs` 在 `items.filter(add|raise)` 基础上按 `skillId` 去重（同一技能对齐多个要素时取 `baseline` 最大的一条）；`apply` 路由先校验 `skillIds ⊆ 当前 diffs`，所以正常路径 `skipped` 恒为 0（spec 示例里的 `skipped: 1` 只在单元测试的 `applyBaseline` 里出现）。
- 关键不变量 / 红线：无 INV-x / CON-x 编号。工程红线（来自 spec）：
  1. `roleReqs` 合入只升不降（`max(ours, baseline)`）；
  2. 锚点只有 COE 确认才写 `skill.refs` + `onetAlign`，重复确认不重复写；
  3. 未装 `onet` 插件时 `/api/onet/*` 一律 400 `ONET_NOT_INSTALLED`；
  4. 写接口用 `requirePerm("skill:write")`，写审计。

## AC 覆盖索引

| AC 编号 | 验收结果 | 覆盖任务 | 证据命令 / 测试名 |
| --- | --- | --- | --- |
| AC-001 | 装 onet 才出现「O*NET 基准」「职业兴趣」两个 tab；未装接口 400 `ONET_NOT_INSTALLED`、roleHints 回退 | 任务 4、任务 7、任务 8 | `node --test tests/onet-api.test.js`：`AC-001 onet: 未登录 401，非 COE 写操作 403`、`AC-001 onet: 未装 onet 插件时 400 ONET_NOT_INSTALLED 且 roleHints 回退`；`npm run build` + 任务 7/8 的静态检查命令与人工验收 |
| AC-002 | 6 个岗位都能列出基线（未对齐要素只读展示） | 任务 1、任务 2、任务 4、任务 6、任务 7 | `node --test tests/onet.test.js`：`AC-002 onet: ROLE_SOC 六个岗位...`、`AC-002 onet: elementLevel...`、`AC-002 onet: onetTotals...`、`AC-002 onet: roleBaseline...`；`tests/onet-api.test.js`：`AC-002 onet: overview 统计 + 6 岗位...` |
| AC-003 | COE 确认锚点后 `skill.refs` / `onetAlign` 各多一条，基线出现 add/raise | 任务 3、任务 4、任务 6、任务 7 | `node --test tests/onet.test.js`：`AC-003 onet: ruleAnchorCandidates...`；`tests/onet-api.test.js`：`AC-003 onet: COE 确认锚点写 refs / onetAlign...` |
| AC-004 | 合入后 `roleReqs` 只升不降 + 审计 `onet.baseline.apply` | 任务 2、任务 4、任务 6、任务 7 | `node --test tests/onet.test.js`：`AC-004 onet: applyBaseline 只升不降`；`tests/onet-api.test.js`：`AC-004 onet: 合入差异只升不降 + 审计 onet.baseline.apply` |
| AC-005 | roleHints 为 O*NET 推导 3 字母码；未装回退文件原值 | 任务 5、任务 8 | `node --test tests/onet-api.test.js`：`AC-005 onet: bootstrap roleHints 用 O*NET 推导` |
| AC-006 | `node --test` 全绿 | 任务 9 | `npm test` |

## DFX 覆盖索引

无（Spec 未定义适用 DFX；本计划不承接 DFX，复用既有 audit / requirePerm / zod 校验）。

## 任务

### 任务 1：`server/onet.js` 常量与 L 换算（ROLE_SOC / ZH_ELEMENT / elementLevel / onetTotals）

**覆盖 AC：** AC-002

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 无（只追加新导出，不改既有函数）

**文件：**
- 修改：`server/onet.js`
- 测试：`tests/onet.test.js`

- [ ] **步骤 1：写失败测试**

把 `tests/onet.test.js` 第 3 行的 import 替换为：

```js
import {
  onetStats, onetOccupation, onetSearch, onetInterestCode, onetMatchElements, onetRef, parseCsv,
  ROLE_SOC, ZH_ELEMENT, elementLevel, onetTotals,
} from "../server/onet.js";
```

在文件末尾追加：

```js
test("AC-002 onet: ROLE_SOC 六个岗位的 SOC 都能取到职业，中文词表是 5 条", () => {
  assert.deepEqual(Object.keys(ROLE_SOC).sort(), ["backend", "frontend", "ops", "pm", "qa", "sec"]);
  for (const [rid, soc] of Object.entries(ROLE_SOC)) {
    const occ = onetOccupation(soc);
    assert.ok(occ && occ.title.length > 0, `${rid} ${soc} 应能取到 O*NET 职业`);
  }
  assert.equal(Object.keys(ZH_ELEMENT).length, 5);
});

test("AC-002 onet: elementLevel 把 Level(0–7) 换算成 L1–L5 并截断", () => {
  assert.equal(elementLevel(0), 1);
  assert.equal(elementLevel(4.12), 3);
  assert.equal(elementLevel(3.88), 3);
  assert.equal(elementLevel(6.23), 4);
  assert.equal(elementLevel(7), 5);
});

test("AC-002 onet: onetTotals 返回各表要素条数（31.1 实算）", () => {
  assert.deepEqual(onetTotals(), { occupations: 1016, skills: 31850, knowledge: 30030, tech: 31821, tasks: 18838 });
});
```

- [ ] **步骤 2：运行测试并确认失败**

```bash
node --test tests/onet.test.js
```

预期：报错 `does not provide an export named 'ROLE_SOC'`（或语法错误）。

- [ ] **步骤 3：写最小实现**

在 `server/onet.js` 末尾追加：

```js
/** 岗位 → O*NET-SOC 职业（静态 6 条） */
export const ROLE_SOC = {
  sec: "15-1212.00",
  qa: "15-1253.00",
  frontend: "15-1254.00",
  backend: "15-1252.00",
  ops: "15-1244.00",
  pm: "15-1299.09",
};

/** 中文技能名 → O*NET 要素英文名（规则词表，命中后仍需 COE 确认） */
export const ZH_ELEMENT = {
  需求分析: ["Systems Analysis"],
  技术方案: ["Technology Design"],
  网络诊断: ["Troubleshooting"],
  产品设计: ["Design"],
  项目管理: ["Management of Personnel Resources"],
};

/** O*NET Level（0–7）→ 我方 L1–L5 */
export function elementLevel(level) {
  const n = Math.round(((Number(level) || 0) / 7) * 5);
  return Math.min(5, Math.max(1, n));
}

/** 各表要素条数（概览页统计用） */
export function onetTotals() {
  const o = getOnet();
  let skills = 0, knowledge = 0, tech = 0, tasks = 0;
  for (const m of o.skills.values()) skills += m.size;
  for (const m of o.knowledge.values()) knowledge += m.size;
  for (const l of o.tech.values()) tech += l.length;
  for (const l of o.tasks.values()) tasks += l.length;
  return { occupations: o.occupations.size, skills, knowledge, tech, tasks };
}
```

- [ ] **步骤 4：运行验证**

```bash
node --test tests/onet.test.js
```

预期：`onet.test.js` 全绿（原 5 条 + 新增 3 条）。

- [ ] **步骤 5：记录检查点**

记录：修改 `server/onet.js`、`tests/onet.test.js`；覆盖 AC-002；验证 `node --test tests/onet.test.js` 通过；剩余风险：无。

### 任务 2：`roleBaseline`（items / diffs）+ `applyBaseline`（只升不降）

**覆盖 AC：** AC-002、AC-004

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** `roleReqs` 合入只升不降

**文件：**
- 修改：`server/onet.js`
- 测试：`tests/onet.test.js`

- [ ] **步骤 1：写失败测试**

`tests/onet.test.js` 的 import 行再补 `roleBaseline, applyBaseline`，之后追加：

```js
const mini = (aligns, reqs) => ({
  skills: [
    { id: "SK44", name: "Kubernetes", aliases: [] },
    { id: "SK37", name: "需求分析", aliases: [] },
  ],
  roleReqs: { backend: reqs },
  onetAlign: aligns,
});

test("AC-002 onet: roleBaseline 产出 items 与 diffs（add / raise / keep / 未对齐 null）", () => {
  const d = mini(
    [
      { skillId: "SK44", soc: "15-1252.00", element: "Kubernetes", kind: "tech" },
      { skillId: "SK37", soc: "15-1252.00", element: "Systems Analysis", kind: "skill" },
    ],
    [["SK37", 1]]
  );
  const b = roleBaseline("backend", d);
  assert.equal(b.soc.code, "15-1252.00");
  const k8s = b.items.find((x) => x.element === "Kubernetes" && x.skillId === "SK44");
  assert.equal(k8s.baseline, 2);
  assert.equal(k8s.action, "add");
  assert.equal(k8s.ours, -1);
  const sa = b.items.find((x) => x.element === "Systems Analysis");
  assert.equal(sa.action, "raise");
  assert.equal(sa.baseline, 3);
  assert.ok(b.items.some((x) => x.skillId === null && x.action === null));
  assert.ok(b.diffs.every((x) => x.action === "add" || x.action === "raise"));
  const keep = roleBaseline("backend", mini([{ skillId: "SK44", soc: "15-1252.00", element: "Kubernetes", kind: "tech" }], [["SK44", 2]]));
  assert.equal(keep.items.find((x) => x.element === "Kubernetes").action, "keep");
  assert.equal(roleBaseline("nope", d), null);
});

test("AC-004 onet: applyBaseline 只升不降", () => {
  const diffs = [
    { skillId: "SK44", skill: "Kubernetes", baseline: 2 },
    { skillId: "SK37", skill: "需求分析", baseline: 3 },
  ];
  const same = applyBaseline([["SK37", 3], ["SK44", 2]], diffs, ["SK44", "SK37"]);
  assert.equal(same.added.length, 0);
  assert.equal(same.raised.length, 0);
  assert.equal(same.skipped, 2);
  const up = applyBaseline([["SK37", 1]], diffs, ["SK37", "SK44"]);
  assert.ok(up.raised.some((x) => x.skillId === "SK37" && x.from === 1 && x.to === 3));
  assert.ok(up.added.some((x) => x.skillId === "SK44" && x.from === 0 && x.to === 2));
  assert.deepEqual(up.reqs.find(([sid]) => sid === "SK37"), ["SK37", 3]);
});
```

- [ ] **步骤 2：运行测试并确认失败**

```bash
node --test tests/onet.test.js
```

预期：报 `roleBaseline` / `applyBaseline` 未导出。

- [ ] **步骤 3：写最小实现**

追加到 `server/onet.js`：

```js
/**
 * 岗位基线：该岗位 SOC 的 O*NET 要素 → 我方 L 级 → 与 roleReqs 比对
 * 返回 { soc: {code, title, description}, items, diffs }；roleId 不在 ROLE_SOC 返回 null
 */
export function roleBaseline(roleId, d) {
  const soc = ROLE_SOC[roleId];
  if (!soc) return null;
  const o = getOnet();
  const occ = o.occupations.get(soc) || { code: soc, title: "", description: "" };
  const aligns = (d.onetAlign || []).filter((a) => a.soc === soc);
  const reqs = new Map((d.roleReqs?.[roleId] || []).map(([sid, lv]) => [sid, lv]));
  const names = new Map((d.skills || []).map((s) => [s.id, s.name]));
  const byName = new Map();
  for (const s of d.skills || []) {
    for (const n of [s.name, ...(s.aliases || [])]) if (n) byName.set(String(n).toLowerCase(), s.id);
  }
  const ruleTech = new Set();
  for (const t of o.tech.get(soc) || []) if (byName.has(String(t.name).toLowerCase())) ruleTech.add(t.name);

  const items = [];
  const addRows = (kind, element, meta) => {
    const hits = aligns.filter((a) => a.kind === kind && a.element === element);
    if (!hits.length) {
      items.push({ kind, element, ...meta, skillId: null, skill: null, ours: -1, action: null });
      return;
    }
    for (const a of hits) {
      const cur = reqs.get(a.skillId);
      const our = cur === undefined ? 0 : cur;
      items.push({
        kind, element, ...meta,
        skillId: a.skillId,
        skill: names.get(a.skillId) || a.skillId,
        ours: cur === undefined ? -1 : cur,
        action: our === 0 ? "add" : meta.baseline > our ? "raise" : "keep",
      });
    }
  };

  for (const kind of ["skill", "knowledge"]) {
    const bucket = kind === "skill" ? o.skills : o.knowledge; // 缓存键是 skills（复数）
    for (const [name, v] of bucket.get(soc) || new Map()) {
      if (v.importance >= 3.5) {
        addRows(kind, name, { importance: v.importance, level: v.level, hot: false, demand: false, baseline: elementLevel(v.level) });
      }
    }
  }
  for (const t of o.tech.get(soc) || []) {
    if (!t.hot && !t.demand) continue;
    const aligned = aligns.some((a) => a.kind === "tech" && a.element === t.name);
    if (!aligned && !ruleTech.has(t.name)) continue;
    addRows("tech", t.name, { importance: null, level: null, hot: !!t.hot, demand: !!t.demand, baseline: t.hot && t.demand ? 2 : 1 });
  }
  const diffMap = new Map();
  for (const it of items) {
    if (it.action !== "add" && it.action !== "raise") continue;
    const cur = diffMap.get(it.skillId);
    if (!cur || it.baseline > cur.baseline) diffMap.set(it.skillId, it);
  }
  return {
    soc: { code: soc, title: occ.title, description: occ.description || "" },
    items,
    diffs: [...diffMap.values()], // 同一 skillId 多个要素对齐时取 baseline 最大的一条
  };
}

/** 把 diffs 里被选中的技能合入 roleReqs（只升不降） */
export function applyBaseline(reqs, diffs, skillIds) {
  const out = (reqs || []).map(([sid, lv]) => [sid, lv]);
  const want = new Set(skillIds || []);
  const added = [];
  const raised = [];
  let skipped = 0;
  for (const df of diffs) {
    if (!want.has(df.skillId)) continue;
    const i = out.findIndex(([sid]) => sid === df.skillId);
    const cur = i === -1 ? 0 : out[i][1];
    if (df.baseline <= cur) { skipped++; continue; }
    if (i === -1) {
      out.push([df.skillId, df.baseline]);
      added.push({ skillId: df.skillId, skill: df.skill, from: 0, to: df.baseline });
    } else {
      out[i][1] = df.baseline;
      raised.push({ skillId: df.skillId, skill: df.skill, from: cur, to: df.baseline });
    }
  }
  return { reqs: out, added, raised, skipped };
}
```

- [ ] **步骤 4：运行验证**

```bash
node --test tests/onet.test.js
```

预期：新增 2 条通过，前面任务的用例仍通过。`AC-004` 断言「只升不降」：`same.skipped === 2` 且 `up.raised` 有 SK37。

- [ ] **步骤 5：记录检查点**

记录：修改 `server/onet.js`、`tests/onet.test.js`；覆盖 AC-002、AC-004；验证通过；剩余风险：`tech` 的 L 换算为经验规则（spec 已记录）。

### 任务 3：`ruleAnchorCandidates`（规则候选锚点）

**覆盖 AC：** AC-003

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 候选不落盘、不写 `skill.refs`

**文件：**
- 修改：`server/onet.js`
- 测试：`tests/onet.test.js`

- [ ] **步骤 1：写失败测试**

`tests/onet.test.js` import 再补 `ruleAnchorCandidates`，文件末尾追加：

```js
test("AC-003 onet: ruleAnchorCandidates 同名命中技术栈（MySQL / Kubernetes / Go）", () => {
  const skills = [
    { id: "SK44", name: "Kubernetes", aliases: [] },
    { id: "SK05", name: "MySQL", aliases: [] },
    { id: "SK03", name: "Golang", aliases: ["Go"] },
  ];
  const cs = ruleAnchorCandidates(skills);
  const k8s = cs.find((c) => c.skillId === "SK44" && c.soc === "15-1252.00");
  assert.ok(k8s && k8s.kind === "tech" && k8s.hot === true && k8s.demand === true);
  assert.ok(cs.some((c) => c.skillId === "SK05" && c.soc === "15-1252.00" && c.element === "MySQL"));
  assert.ok(cs.some((c) => c.skillId === "SK03" && c.element === "Go"));
  const keys = cs.map((c) => [c.skillId, c.soc, c.element, c.kind].join("|"));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(cs.every((c) => c.source === "rule" && c.title.length > 0));
});
```

- [ ] **步骤 2：运行测试并确认失败**

```bash
node --test tests/onet.test.js
```

预期：`ruleAnchorCandidates` 未导出。

- [ ] **步骤 3：写最小实现**

追加到 `server/onet.js`：

```js
/** 规则候选锚点：tech 同名（Workplace Example = 技能名/别名）+ 中文词表命中 */
export function ruleAnchorCandidates(skills) {
  const o = getOnet();
  const byName = new Map();
  for (const s of skills || []) {
    for (const n of [s.name, ...(s.aliases || [])]) if (n) byName.set(String(n).toLowerCase(), s);
  }
  const out = [];
  const seen = new Set();
  const push = (c) => {
    const k = [c.skillId, c.soc, c.element, c.kind].join("|");
    if (seen.has(k)) return;
    seen.add(k);
    out.push(c);
  };
  for (const soc of Object.values(ROLE_SOC)) {
    const title = (o.occupations.get(soc) || {}).title || "";
    for (const t of o.tech.get(soc) || []) {
      const sk = byName.get(String(t.name).toLowerCase());
      if (sk) push({ skillId: sk.id, skill: sk.name, soc, title, element: t.name, kind: "tech", hot: !!t.hot, demand: !!t.demand, source: "rule" });
    }
    for (const [zh, els] of Object.entries(ZH_ELEMENT)) {
      const sk = byName.get(zh.toLowerCase());
      if (!sk) continue;
      for (const el of els) {
        for (const kind of ["skill", "knowledge"]) {
          const m = (kind === "skill" ? o.skills : o.knowledge).get(soc);
          if (m && m.has(el)) push({ skillId: sk.id, skill: sk.name, soc, title, element: el, kind, hot: false, demand: false, source: "rule" });
        }
      }
    }
  }
  return out;
}
```

- [ ] **步骤 4：运行验证**

```bash
node --test tests/onet.test.js
```

预期：新用例通过（Kubernetes 15-1252.00 命中 hot+demand，MySQL 命中，Golang 走别名 Go 命中，去重后键唯一）。

- [ ] **步骤 5：记录检查点**

记录：修改 `server/onet.js`、`tests/onet.test.js`；覆盖 AC-003；验证通过；剩余风险：中文词表只有 5 条（spec 风险已记录）。

### 任务 4：5 个 `/api/onet/*` 路由 + `tests/onet-api.test.js`

**覆盖 AC：** AC-001、AC-002、AC-003、AC-004

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 插件门控 400 `ONET_NOT_INSTALLED`；写接口 `requirePerm("skill:write")`；confirm 去重；审计 `onet.baseline.apply` / `onet.anchor.confirm`

**文件：**
- 修改：`server/app.js`
- 测试：新建 `tests/onet-api.test.js`

- [ ] **步骤 1：写失败测试**

新建 `tests/onet-api.test.js`（照 `tests/api.test.js` 的 demo 租户模式；demo 已装 onet）：

```js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";

// AC-006：本文件与 tests/onet.test.js 由 npm test（node --test tests/*.test.js）全量跑通
process.env.SKILLGRAPH_AI_DISABLED = "1";
process.env.SKILLGRAPH_SGREP_DISABLED = "1";
process.env.SKILLGRAPH_TENANT = "demo"; // demo 租户已装 onet 插件

const tmpFile = path.join(os.tmpdir(), `skill-graph-onet-test-${Date.now()}.json`);
const store = createStore(tmpFile);
const app = createApp(store);
let server;
let base;
const tokens = new Map();

async function tokenFor(role) {
  if (!tokens.has(role)) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: role, password: `${role}123` }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(`login failed for ${role}: ${JSON.stringify(j)}`);
    tokens.set(role, j.data.token);
  }
  return tokens.get(role);
}

async function req(method, url, body, role = "admin") {
  const headers = { "Content-Type": "application/json" };
  if (role !== null) headers.Authorization = `Bearer ${await tokenFor(role)}`;
  const resp = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await resp.json();
  return { status: resp.status, json };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(() => {
  server && server.close();
  try {
    fs.unlinkSync(tmpFile);
  } catch {}
});

test("AC-001 onet: 未登录 401，非 COE 写操作 403", async () => {
  const anon = await req("GET", "/api/onet/overview", undefined, null);
  assert.equal(anon.status, 401);
  const noPerm = await req(
    "POST",
    "/api/onet/anchors/confirm",
    { skillId: "SEC04", soc: "15-1252.00", element: "Kubernetes", kind: "tech" },
    "employee"
  );
  assert.equal(noPerm.status, 403);
  const noPerm2 = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "employee");
  assert.equal(noPerm2.status, 403);
});

test("AC-001 onet: 未装 onet 插件时 400 ONET_NOT_INSTALLED 且 roleHints 回退", async () => {
  const saved = store.data.pluginInstalled;
  store.data.pluginInstalled = saved.filter((x) => x !== "onet");
  try {
    const r = await req("GET", "/api/onet/overview");
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "ONET_NOT_INSTALLED");
    const boot = (await req("GET", "/api/bootstrap")).json.data;
    assert.deepEqual(boot.interest.roleHints.backend, ["I", "C"]);
  } finally {
    store.data.pluginInstalled = saved;
  }
});

test("AC-002 onet: overview 统计 + 6 岗位；baseline 列出要素；未知岗位 400", async () => {
  const ov = await req("GET", "/api/onet/overview");
  assert.equal(ov.status, 200);
  assert.equal(ov.json.data.stats.occupations, 1016);
  assert.equal(ov.json.data.roles.length, 6);
  assert.ok(ov.json.data.roles.every((r) => r.soc && r.title));

  for (const r of ov.json.data.roles) {
    const rb = await req("GET", `/api/onet/baseline/${r.id}`);
    assert.equal(rb.status, 200, `${r.id} 基线可列出`);
    assert.ok(rb.json.data.items.length > 0, `${r.id} 基线 items 不为空`);
  }

  const b = await req("GET", "/api/onet/baseline/backend");
  assert.equal(b.status, 200);
  assert.equal(b.json.data.soc.code, "15-1252.00");
  assert.ok(b.json.data.items.length > 0);
  assert.ok(b.json.data.items.some((x) => x.skillId === null && x.action === null));

  const bad = await req("GET", "/api/onet/baseline/unknown");
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "VALIDATION");
});

test("AC-003 onet: COE 确认锚点写 refs / onetAlign，基线出现 add，重复确认不重复写", async () => {
  const NEW_REF = "15-1252 Software Developers — Technology: Kubernetes";
  const before = await req("GET", "/api/onet/baseline/backend");
  assert.ok(!before.json.data.diffs.some((x) => x.skillId === "SEC04"));

  const a0 = await req("GET", "/api/onet/anchors");
  assert.equal(a0.status, 200);
  assert.ok(Array.isArray(a0.json.data.candidates));
  assert.equal(a0.json.data.confirmed.length, 0);
  const ov0 = await req("GET", "/api/onet/overview");
  assert.equal(ov0.json.data.align.confirmed, 0);

  const boot0 = (await req("GET", "/api/bootstrap")).json.data;
  const refsBefore = (boot0.skills.find((s) => s.id === "SEC04").refs || []).length;

  const body = { skillId: "SEC04", soc: "15-1252.00", element: "Kubernetes", kind: "tech", source: "rule" };
  const conf = await req("POST", "/api/onet/anchors/confirm", body, "coe");
  assert.equal(conf.status, 200);
  assert.equal(conf.json.data.align.skillId, "SEC04");
  assert.equal(conf.json.data.ref.text, NEW_REF);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  const sk = boot.skills.find((s) => s.id === "SEC04");
  assert.equal((sk.refs || []).length, refsBefore + 1, "demo 的 SEC04 本来就有一条含 Kubernetes 的 refs，这里按 +1 断言");
  assert.equal((sk.refs || []).filter((r) => r.text === NEW_REF).length, 1);
  assert.ok((boot.onetAlign || []).some((a) => a.skillId === "SEC04" && a.element === "Kubernetes"));
  assert.ok(boot.audits.some((a) => a.action === "onet.anchor.confirm"));

  const a1 = await req("GET", "/api/onet/anchors");
  assert.equal(a1.json.data.confirmed.length, 1);
  assert.equal(a1.json.data.confirmed[0].skillId, "SEC04");
  assert.ok(a1.json.data.confirmed[0].title.length > 0);
  assert.ok(!a1.json.data.candidates.some((c) => c.skillId === "SEC04" && c.element === "Kubernetes"));
  const ov1 = await req("GET", "/api/onet/overview");
  assert.equal(ov1.json.data.align.confirmed, 1);

  const after = await req("GET", "/api/onet/baseline/backend");
  const d = after.json.data.diffs.find((x) => x.skillId === "SEC04");
  assert.ok(d && d.action === "add" && d.baseline === 2);

  const again = await req("POST", "/api/onet/anchors/confirm", body, "coe");
  assert.equal(again.status, 200);
  const boot2 = (await req("GET", "/api/bootstrap")).json.data;
  const sk2 = boot2.skills.find((s) => s.id === "SEC04");
  assert.equal((sk2.refs || []).filter((r) => r.text === NEW_REF).length, 1);
  assert.equal((boot2.onetAlign || []).filter((a) => a.skillId === "SEC04" && a.element === "Kubernetes").length, 1);
});

test("AC-004 onet: 合入差异只升不降 + 审计 onet.baseline.apply", async () => {
  const ap = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "coe");
  assert.equal(ap.status, 200);
  assert.ok(ap.json.data.added.some((x) => x.skillId === "SEC04" && x.to === 2));

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok((boot.roleReqs.backend || []).some(([sid, lv]) => sid === "SEC04" && lv === 2));
  assert.ok(boot.audits.some((a) => a.action === "onet.baseline.apply"));

  const again = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "coe");
  assert.equal(again.status, 400);
});
```

- [ ] **步骤 2：运行测试并确认失败**

```bash
node --test tests/onet-api.test.js
```

预期：`/api/onet/overview` 返回 404（路由未实现）。

- [ ] **步骤 3：写最小实现**

`server/app.js` 顶部 import 区（`import { loadInterest } from "./interest.js";` 下面）追加：

```js
import { ROLE_SOC, onetTotals, roleBaseline, applyBaseline, ruleAnchorCandidates, onetInterestCode, getOnet } from "./onet.js";
```

在 `app.post("/api/jd/benchmark", ...)` 那段之后、`// 我的采集凭据` 注释之前插入（在 `createApp` 闭包内）：

```js
  // ---------- O*NET 基准（V2 spec: .project/specs/onet-baseline/spec.md） ----------
  const hasOnet = () => (store.data.pluginInstalled || []).includes("onet");
  const onetFail = (res) => fail(res, 400, "ONET_NOT_INSTALLED", "先在 系统 → 插件 安装 O*NET 插件");

  app.get("/api/onet/overview", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const roles = Object.entries(ROLE_SOC).map(([id, soc]) => {
      const r = (d.roles || []).find((x) => x.id === id);
      const b = roleBaseline(id, d);
      return { id, name: r ? r.name : id, soc, title: b ? b.soc.title : "", diffs: b ? b.diffs.length : 0 };
    });
    const confirmed = d.onetAlign || [];
    const keys = new Set(confirmed.map((a) => [a.skillId, a.soc, a.element, a.kind].join("|")));
    const candidates = ruleAnchorCandidates(d.skills).filter((c) => !keys.has([c.skillId, c.soc, c.element, c.kind].join("|")));
    ok(res, { stats: onetTotals(), roles, align: { confirmed: confirmed.length, candidates: candidates.length } });
  });

  app.get("/api/onet/baseline/:roleId", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const b = roleBaseline(req.params.roleId, d);
    if (!b) return fail(res, 400, "VALIDATION", "该岗位还没有 O*NET 映射");
    const role = (d.roles || []).find((x) => x.id === req.params.roleId) || { id: req.params.roleId, name: req.params.roleId };
    ok(res, { role, ...b });
  });

  app.post("/api/onet/baseline/:roleId/apply", requirePerm("skill:write"), (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const parsed = z.object({ skillIds: z.array(z.string().min(1)).min(1).max(100) }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const roleId = req.params.roleId;
    const b = roleBaseline(roleId, d);
    if (!b) return fail(res, 400, "VALIDATION", "该岗位还没有 O*NET 映射");
    const allowed = new Set(b.diffs.map((x) => x.skillId));
    const bad = parsed.data.skillIds.filter((x) => !allowed.has(x));
    if (bad.length) return fail(res, 400, "VALIDATION", `这些技能不在可合入差异里：${bad.join(", ")}`);
    const out = applyBaseline(d.roleReqs[roleId] || [], b.diffs, parsed.data.skillIds);
    d.roleReqs[roleId] = out.reqs;
    const hitList = [...out.added, ...out.raised].map((x) => `${x.skillId} ${x.skill} L${x.to}`).join("、") || "无";
    store.audit(req.actor, "onet.baseline.apply", roleId, `${roleId} 新增 ${out.added.length} / 提升 ${out.raised.length}：${hitList}`);
    store.save();
    ok(res, { added: out.added, raised: out.raised, skipped: out.skipped });
  });

  app.get("/api/onet/anchors", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const o = getOnet();
    const names = new Map((d.skills || []).map((s) => [s.id, s.name]));
    const confirmed = (d.onetAlign || []).map((a) => ({
      ...a,
      skill: names.get(a.skillId) || a.skillId,
      title: (o.occupations.get(a.soc) || {}).title || "",
    }));
    const keys = new Set((d.onetAlign || []).map((a) => [a.skillId, a.soc, a.element, a.kind].join("|")));
    const candidates = ruleAnchorCandidates(d.skills).filter((c) => !keys.has([c.skillId, c.soc, c.element, c.kind].join("|")));
    ok(res, { confirmed, candidates });
  });

  app.post("/api/onet/anchors/confirm", requirePerm("skill:write"), (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const parsed = z
      .object({
        skillId: z.string().min(1),
        soc: z.string().min(1),
        element: z.string().min(1),
        kind: z.enum(["skill", "knowledge", "tech"]),
        source: z.string().max(20).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const { skillId, soc, element, kind } = parsed.data;
    const d = store.data;
    const skill = (d.skills || []).find((s) => s.id === skillId);
    if (!skill) return fail(res, 400, "VALIDATION", `未知技能 ${skillId}`);
    if (!Object.values(ROLE_SOC).includes(soc)) return fail(res, 400, "VALIDATION", `soc 不在 6 个岗位映射里：${soc}`);
    const o = getOnet();
    const bucket = kind === "skill" ? o.skills : kind === "knowledge" ? o.knowledge : null;
    const exists = kind === "tech" ? (o.tech.get(soc) || []).some((t) => t.name === element) : !!(bucket && bucket.get(soc) && bucket.get(soc).has(element));
    if (!exists) return fail(res, 400, "VALIDATION", `该 SOC 的 ${kind} 里没有要素：${element}`);
    const key = [skillId, soc, element, kind].join("|");
    const dup = (d.onetAlign || []).find((a) => [a.skillId, a.soc, a.element, a.kind].join("|") === key);
    if (dup) return ok(res, { align: dup, ref: null });
    const title = (o.occupations.get(soc) || {}).title || "";
    const label = { skill: "Skills", knowledge: "Knowledge", tech: "Technology" }[kind];
    const align = { skillId, soc, element, kind, source: parsed.data.source || "rule", by: req.actor, at: new Date().toISOString() };
    const ref = {
      t: "O*NET",
      text: `${soc.replace(/\.00$/, "")} ${title} — ${label}: ${element}`,
      url: `https://www.onetonline.org/link/summary/${soc}`,
    };
    d.onetAlign = [...(d.onetAlign || []), align];
    skill.refs = [...(skill.refs || []), ref];
    const zh = { skill: "技能", knowledge: "知识", tech: "技术" }[kind];
    store.audit(req.actor, "onet.anchor.confirm", skillId, `${skillId} ${skill.name} ← ${soc} · ${zh}：${element}`);
    store.save();
    ok(res, { align, ref });
  });
```

- [ ] **步骤 4：运行验证**

```bash
node --test tests/onet-api.test.js
```

预期：5 条用例全通过（AC-001 两条、AC-002、AC-003、AC-004）。若 `AC-003` 中 `d.baseline === 2` 失败，先确认 demo 租户 `roleReqs.backend` 里没有 `SEC04`。

- [ ] **步骤 5：记录检查点**

记录：修改 `server/app.js`；新建 `tests/onet-api.test.js`；覆盖 AC-001、AC-002、AC-003、AC-004；验证通过。

说明（避免执行者误判）：
- `onetAlign` 不预置进 `server/data/db.json`，各处运行时 `d.onetAlign || []` 兜底（spec §2.4 文件清单里的 db.json 改动可省略，`store.js` 不用改）；
- `skipped` 只在「同一 skillId 重复行 / 当前 roleReqs 已达基线」时计数，正常路径为 0；
- demo 租户的 `SEC04` 初始就有一条 `refs`（text 含 Kubernetes），确认后 refs 变 2 条属预期（去重键是 `skillId|soc|element|kind`，不是 text）；
- demo 词典（29 条）无 `aliases`、技能名是中文，`ruleAnchorCandidates` 只命中 6 条（`PM02 项目管理` → `Management of Personnel Resources`，6 个 SOC 各 1 条，`kind=skill`；`overview.align.candidates` 在 demo 为 6）；接口测试的 confirm 走参数校验，不依赖候选；真实 75 条词典的 qianxin 租户候选更多（约 109 条，其中 `hot=false && demand=false` 的 tech 条目如 Tcpdump、Wireshark 确认后只写 refs / onetAlign、不出 diff，别误判为 bug）；
- 写接口的 `requirePerm("skill:write")` 是中间件，先于处理函数里的 `hasOnet()`：未装 onet 时无权限用户拿 403、有权限用户拿 400 `ONET_NOT_INSTALLED`（先鉴权后门控，有意为之）；
- `tests/onet-api.test.js` 内 AC-003 → AC-004 按声明顺序共享同一个 store，不要给本文件加 `concurrency` 或调换用例顺序。

### 任务 5：bootstrap 的 `interest.roleHints` 改 O*NET 推导

**覆盖 AC：** AC-005

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 未装 onet 时保持 `interest.json` 原值（回退）

**文件：**
- 修改：`server/app.js`
- 测试：`tests/onet-api.test.js`

- [ ] **步骤 1：写失败测试**

`tests/onet-api.test.js` 末尾追加：

```js
test("AC-005 onet: bootstrap roleHints 用 O*NET 推导（3 字母码）", async () => {
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.deepEqual(boot.interest.roleHints.backend, ["I", "C", "R"]);
  assert.deepEqual(boot.interest.roleHints.pm, ["E", "C", "I"]);
  assert.equal(boot.interest.roleHints.sec.length, 3);
});
```

- [ ] **步骤 2：运行测试并确认失败**

```bash
node --test tests/onet-api.test.js
```

预期：失败（当前 `roleHints.backend` 是文件里的 `["I","C"]`）。

- [ ] **步骤 3：写最小实现**

`server/app.js` 的 `app.get("/api/bootstrap", ...)` 之前（同一个 `createApp` 闭包内）加：

```js
  function interestForBootstrap() {
    const interest = loadInterest();
    if (!(store.data.pluginInstalled || []).includes("onet")) return interest;
    const hints = {};
    for (const [rid, soc] of Object.entries(ROLE_SOC)) {
      const c = onetInterestCode(soc);
      if (c && c.code) hints[rid] = c.code.split("");
    }
    return { ...interest, roleHints: hints };
  }
```

把 bootstrap 的 `interest: loadInterest(),` 改为 `interest: interestForBootstrap(),`。

- [ ] **步骤 4：运行验证**

```bash
node --test tests/onet-api.test.js
```

预期：全绿（6 条）；`AC-001` 的「未装回退」用例仍通过。

- [ ] **步骤 5：记录检查点**

记录：修改 `server/app.js`；覆盖 AC-005；验证通过；剩余风险：`roleHints` 推导值会改变兴趣页「匹配的岗位方向」结果（frontend 手写 A+I 变为 C+I+A），论文截图如需同步另行处理。

### 任务 6：`src/api.js` 新增 5 个 O*NET 方法

**覆盖 AC：** 无（工程支撑：为任务 7 的页面提供调用，由 AC-002 / AC-003 / AC-004 的页面验收）

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 无

**文件：**
- 修改：`src/api.js`

- [ ] **步骤 1：写实现（前端无单测框架，直接写实现）**

在 `src/api.js` 的 `api` 对象里、`jdBenchmark: ...` 后面加：

```js
  // O*NET 基准（V2：岗位基线 + 技能锚点）
  onetOverview: () => request("GET", "/api/onet/overview"),
  onetBaseline: (roleId) => request("GET", `/api/onet/baseline/${encodeURIComponent(roleId)}`),
  onetApplyBaseline: (roleId, skillIds) => request("POST", `/api/onet/baseline/${encodeURIComponent(roleId)}/apply`, { skillIds }),
  onetAnchors: () => request("GET", "/api/onet/anchors"),
  onetConfirmAnchor: (body) => request("POST", "/api/onet/anchors/confirm", body),
```

- [ ] **步骤 2：运行验证**

```bash
npm run build
```

预期：vite build 通过（无语法错误）。

- [ ] **步骤 3：记录检查点**

记录：修改 `src/api.js`；验证 `npm run build` 通过；剩余风险：无。

### 任务 7：`Onet.vue` + `JobsSkills.vue` 的「O*NET 基准」tab

**覆盖 AC：** AC-001、AC-002、AC-003、AC-004

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** tab 受 `hasPlugin("onet")` 门控；按钮受 `skill:write` 控制

**文件：**
- 新建：`src/views/Onet.vue`
- 修改：`src/views/JobsSkills.vue`

- [ ] **步骤 1：写 `src/views/Onet.vue` 的 script 部分**

```js
// src/views/Onet.vue —— script setup 部分（不含 SFC 标签）
import { computed, onMounted, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const KIND_LABEL = { skill: "技能", knowledge: "知识", tech: "技术" };

const store = useAppStore();
const D = computed(() => store.data || {});
const perms = computed(() => {
  const r = ((D.value && D.value.rbacRoles) || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canSkill = computed(() => perms.value.includes("*") || perms.value.includes("skill:write"));

const overview = ref(null);
const roleId = ref("");
const baseline = ref(null);
const anchors = ref(null);
const sub = ref("baseline");
const busy = ref(false);
const picked = ref([]);
const confirmOpen = ref(false);

const roles = computed(() => (overview.value && overview.value.roles) || []);
const curRole = computed(() => roles.value.find((r) => r.id === roleId.value) || null);
const pickedItems = computed(() => ((baseline.value && baseline.value.diffs) || []).filter((d) => picked.value.includes(d.skillId)));

async function loadOverview() {
  overview.value = await api.onetOverview();
  if (!roleId.value && roles.value.length) roleId.value = roles.value[0].id;
}

async function loadBaseline() {
  if (!roleId.value) return;
  baseline.value = await api.onetBaseline(roleId.value);
  picked.value = (baseline.value.diffs || []).map((d) => d.skillId);
}

async function loadAnchors() {
  anchors.value = await api.onetAnchors();
}

onMounted(async () => {
  busy.value = true;
  try {
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "O*NET 加载失败", "error");
  } finally {
    busy.value = false;
  }
});

watch(roleId, async (v, old) => {
  if (!old) return; // 首次赋值由 onMounted 的 loadBaseline 负责，避免首屏重复请求
  try {
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "基线加载失败", "error");
  }
});

watch(sub, async (v) => {
  if (v === "anchors" && !anchors.value) {
    try {
      await loadAnchors();
    } catch (e) {
      store.toast(e.message || "锚点加载失败", "error");
    }
  }
});

function openConfirm() {
  if (!picked.value.length) return;
  confirmOpen.value = true;
}

async function apply() {
  confirmOpen.value = false;
  busy.value = true;
  try {
    const out = await api.onetApplyBaseline(roleId.value, picked.value);
    store.toast(`已合入：新增 ${out.added.length} / 提升 ${out.raised.length}`, "ok");
    await store.load();
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "合入失败", "error");
  } finally {
    busy.value = false;
  }
}

async function confirmAnchor(c) {
  busy.value = true;
  try {
    await api.onetConfirmAnchor({ skillId: c.skillId, soc: c.soc, element: c.element, kind: c.kind, source: c.source });
    store.toast(`已确认锚点：${c.skillId} ${c.skill} ← ${c.soc}`, "ok");
    await loadAnchors();
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "确认失败", "error");
  } finally {
    busy.value = false;
  }
}
```

- [ ] **步骤 2：写 `src/views/Onet.vue` 的模板与样式**

模板（用 Vue 3 SFC 写，结构按下列顺序；类名复用现有全局样式 `.page-head` `.tabs` `.tab-btn` `.card` `.dict-table` `.badge` `.btn` `.modal-mask` `.modal` `.modal-actions` `.inline-actions` `.hint` `.small` `.muted` `.empty`）：

1. 根 `div`：
   - `.page-head` → `h1` 文案 `O*NET 基准` + `span.hint` `O*NET 31.1 离线库 · CC BY 4.0`；`p.sub`（`v-if="overview"`）显示 `overview.stats.occupations` 个职业 · `skills` 技能要素 · `knowledge` 知识要素 · `tech` 技术工具 · `tasks` 任务 + `span.muted` 数据来源 onetonline.org，CC BY 4.0
   - 岗位 chips：`.tabs` 里 `v-for="r in roles"` → `button.tab-btn`，`:class="{ active: roleId === r.id }"`，`:key="r.id"`，`@click="roleId = r.id"`，文案 `{{ r.name }} · 差异 {{ r.diffs }}`
   - 子 tab：`.tabs` 两个 `button.tab-btn`（`岗位基线` / `技能锚点候选`），`:class="{ active: sub === '...' }"`，`@click="sub = '...'"`
2. 岗位基线（`v-if="sub === 'baseline' && baseline"`）→ `.card`：
   - `h3`：`{{ baseline.soc.code }} {{ baseline.soc.title }}` + `span.hint` 说明「O*NET 岗位基线 vs 我方岗位技能矩阵」
   - `p.small.muted`：`{{ baseline.soc.description }}`
   - `table.dict-table`：表头 8 列（空勾选列 / O*NET 要素 / 类型 / 重要度·等级 / 基线 / 对齐技能 / 我方 / 动作）；`v-for="(it, i) in baseline.items"` `:key="i"`
     - 勾选：`input` `type="checkbox"` `:value="it.skillId"` `v-model="picked"`，仅 `v-if="canSkill && (it.action === 'add' || it.action === 'raise')"`
     - 类型：`span.badge.info` + `KIND_LABEL[it.kind]`
     - 重要度：`it.kind === 'tech'` 时显示 `Hot` / `In Demand` 文案（`it.hot` / `it.demand`），否则 `{{ it.importance }} / {{ it.level }}`
     - 基线 `L{{ it.baseline }}`；对齐技能 `it.skillId ? it.skillId + ' ' + it.skill : '未对齐'`；我方 `it.ours > 0 ? 'L' + it.ours : '—'`
     - 动作：`add` → `span.badge.warn` 新增；`raise` → `span.badge.danger` 提升；`keep` → `span.badge.ok` 已满足；`null` → `span.small.muted` —
   - `.inline-actions`（`v-if="canSkill"`）：`button.btn.primary.small` 文案 `合入所选（{{ picked.length }}）`，`:disabled="busy || !picked.length"`，`@click="openConfirm"`；`span.hint` 「只升不降：合入写 roleReqs，并记一条审计 onet.baseline.apply」
3. 技能锚点候选（`v-if="sub === 'anchors' && anchors"`）：
   - `.card`：`h3` 技能锚点候选 + `span.hint`；无候选时 `p.empty`；否则 `table.dict-table`：列 技能 / 候选锚点 / 来源 / 操作
     - 技能 `{{ c.skillId }} {{ c.skill }}`；候选锚点 `{{ c.soc }} {{ c.title }} · {{ c.element }}` + `span.badge.info` `KIND_LABEL[c.kind]` + `Hot` / `In Demand` badge；来源 `c.source === 'rule' ? '规则' : c.source`；操作 `button.btn.primary.small` 确认，`v-if="canSkill"`，`:disabled="busy"`，`@click="confirmAnchor(c)"`
   - `.card`（`v-if="anchors.confirmed.length"`）：`h3` 已确认锚点；`table.dict-table` 列 技能 / SOC / 要素 / 类型 / 确认人 / 时间（`a.skillId a.skill`、`a.soc a.title`、`a.element`、`KIND_LABEL[a.kind]`、`a.by`、`a.at`）
4. 确认弹窗（`v-if="confirmOpen"`）：`.modal-mask`（`@click.self="confirmOpen = false"`）→ `.modal`：`h3` 合入岗位基线（`curRole ? curRole.name : ''`）；`p.small.muted` 只升不降说明；`ul.small` 遍历 `pickedItems` 显示 `新增/提升` + `skillId` + `skill` → `L{{ it.baseline }}`；`.modal-actions` 两个按钮（`取消` 关闭、`确认合入` `@click="apply"` `:disabled="busy"`）

样式：无需新增（全部复用全局样式）。

注：`picked` 以 `skillId` 为粒度（`diffs` 已按 skillId 去重）；勾选框只出现在 `add` / `raise` 行，`items` 里同一 `skillId` 若因对齐多个要素而有多行，勾选会联动，属预期。

- [ ] **步骤 3：改 `src/views/JobsSkills.vue`**

```js
import Onet from "./Onet.vue";
```
`TABS` 里在 `grade` 之前加一行：

```js
  ...(hasPlugin("onet") ? [["onet", "O*NET 基准"]] : []),
```

模板里（`GradeStd` 那行之前）加一行渲染：`Onet` 组件，条件 `v-else-if` 为 `tab === 'onet'`（与现有 `Jd` / `Dictionary` / `GradeStd` 的写法一致，`script setup` 已 `import Onet`）。

- [ ] **步骤 4：运行验证**

```bash
npm run build
node -e 'const fs=require("fs");const a=fs.readFileSync("src/views/JobsSkills.vue","utf8");console.log(/hasPlugin\("onet"\)/.test(a), /Onet\.vue/.test(a));'
```

预期：vite build 通过；静态检查输出 `true true`（tab 受 `hasPlugin("onet")` 门控且引入了 `Onet.vue`）。
人工验收（有真实 75 条词典的 qianxin 租户）：用 Node ≥ 22 启动 `node server/index.js`，COE 登录 → 「职位与技能 → O*NET 基准」→ 选「后端开发」看基线表 → 点「技能锚点候选」看候选表 → 确认一条 → 回「岗位基线」出现差异 → 合入；再 系统 → 插件 卸载 onet 后刷新，「O*NET 基准」tab 消失、`?tab=onet` 回落「岗位」。

- [ ] **步骤 5：记录检查点**

记录：新建 `src/views/Onet.vue`；修改 `src/views/JobsSkills.vue`；覆盖 AC-001、AC-002、AC-003、AC-004；验证 `npm run build` 通过；剩余风险：无自动化 UI 测试（与其它页面一致）。

### 任务 8：`ProfileHome.vue` 的「职业兴趣」tab 加 onet 门控

**覆盖 AC：** AC-001、AC-005

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 没装 onet 不显示「职业兴趣」tab，且 `?tab=interest` 回落 `profile`

**文件：**
- 修改：`src/views/ProfileHome.vue`

- [ ] **步骤 1：写实现**

把 `src/views/ProfileHome.vue` 的 script setup 部分改成（不含 SFC 标签）：

```js
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import Profile from "./Profile.vue";
import Interest from "./Interest.vue";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

// 插件驱动：没装 onet 不显示「职业兴趣」
const hasOnet = computed(() => (((store.data && store.data.plugins) || []).some((p) => p.id === "onet" && p.installed)));
const TABS = computed(() => [["profile", "技能档案"], ...(hasOnet.value ? [["interest", "职业兴趣"]] : [])]);
const tab = computed({
  get: () => (hasOnet.value && route.query.tab === "interest" ? "interest" : "profile"),
  set: (v) => router.replace({ path: "/profile", query: { ...route.query, tab: v } }),
});
```

模板块保持原样（`v-for="[k, n] in TABS"` 对 computed 数组照常工作）。

- [ ] **步骤 2：运行验证**

```bash
npm run build
node -e 'const fs=require("fs");const b=fs.readFileSync("src/views/ProfileHome.vue","utf8");console.log(/hasOnet/.test(b), /职业兴趣/.test(b));'
```

预期：vite build 通过；静态检查输出 `true true`。人工验收：装 onet 时「我的档案」出现「职业兴趣」tab；系统 → 插件 卸载 onet 后刷新，tab 消失且 `?tab=interest` 回落「技能档案」。

- [ ] **步骤 3：记录检查点**

记录：修改 `src/views/ProfileHome.vue`；覆盖 AC-001、AC-005；验证 build + 静态检查通过；剩余风险：无。

### 任务 9：全量回归 + AC 映射清点

**覆盖 AC：** AC-006

**覆盖 DFX：** 无（本任务不承接 DFX）

**守护不变量 / 红线：** 不得修改既有测试来「让测试通过」

**文件：**
- 检查：`tests/onet.test.js`、`tests/onet-api.test.js`

- [ ] **步骤 1：确认 AC 编号出现在测试名里**

```bash
node -e 'const fs=require("fs");const t=fs.readFileSync("tests/onet.test.js","utf8")+fs.readFileSync("tests/onet-api.test.js","utf8");console.log([...t.matchAll(/test\("(AC-\d{3})/g)].map((m)=>m[1]).join(","));'
```

预期：输出包含 `AC-001,AC-002,AC-003,AC-004,AC-005`（AC-006 只在 `tests/onet-api.test.js` 顶部注释里作为全量验证标记）。

- [ ] **步骤 2：运行验证（全量）**

```bash
npm test
```

预期：全部测试通过（含 `tests/onet.test.js`、`tests/onet-api.test.js` 与既有 `tests/api.test.js` 等）。

- [ ] **步骤 3：记录检查点**

记录：无新增文件；覆盖 AC-006；验证 `npm test` 全绿；剩余风险：`tests/onet-api.test.js` 依赖 demo 租户已装 onet（`server/data/tenants/demo/plugins.json`），若 demo 租户插件列表变动需同步。
