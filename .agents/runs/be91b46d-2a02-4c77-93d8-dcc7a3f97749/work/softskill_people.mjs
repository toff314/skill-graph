// 给 7 名成员各补 2 条软技能评估（取自该岗位 SOC 的 O*NET 软技能要素，覆盖全部 14 项软技能），并重算分数/等级
import fs from "node:fs";
import { recalcSkill } from "file:///D:/work/skill-graph/server/xp.js";

const dbPath = "D:/work/skill-graph/server/data/db.json";
const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
const P = Object.fromEntries(db.people.map((p) => [p.id, p]));

// pid, sid, self, leader, ev 文本（resumeLevel 固定 2 → 基准分 30）
const PLAN = [
  ["p1", "SK85", 6, 7, "360° 环评：CSPM 3.2.0 需求评审中指出方案风险，推动改为灰度发布"],
  ["p1", "SK91", 2, 3, "绩效面谈记录：在 CIEM 过度授权治理中优先处理高危权限，收敛 3 类风险点"],
  ["p2", "SK90", 6, 6, "360° 环评：主导云原生流量采集的故障定位，2 天内收敛根因"],
  ["p2", "SK88", 3, 4, "绩效指标命中：输出检测引擎评测报告 3 篇，全员复用"],
  ["p3", "SK92", 2, 3, "绩效指标命中：维护测试验证组用例通过率看板，按周复盘"],
  ["p3", "SK86", 2, 3, "360° 环评：快速读懂 CSPM 3.2.0 检测需求文档并拆出测试点"],
  ["p4", "SK94", 6, 6, "360° 环评：评估交付实施流程瓶颈，推动 2 个季度交付提效方案"],
  ["p4", "SK98", 2, 3, "绩效指标命中：交付环境巡检自动化，线上告警响应时间下降 40%"],
  ["p7", "SK97", 3, 3, "绩效指标命中：分析前端体验组需求数据，提出组件复用改造"],
  ["p7", "SK93", 2, 3, "360° 环评：3 个月内自学 Vue 3 组合式 API 并落地 2 个页面"],
  ["p13", "SK95", 6, 7, "360° 环评：协调产品、研发、测试 3 方完成 CSPM 3.2.0 版本规划"],
  ["p13", "SK96", 2, 3, "绩效指标命中：按季度拆解产品路线图并按时交付 4 个里程碑"],
  ["p14", "SK89", 6, 6, "360° 环评：客户需求评审会上清晰讲解决策，获 3 位协作方认可"],
  ["p14", "SK87", 3, 4, "绩效指标命中：客户访谈 6 场，完整记录并转化 12 条需求"],
];

let n = 0;
for (const [pid, sid, self, leader, text] of PLAN) {
  const p = P[pid];
  if (!p) throw new Error("no person " + pid);
  if (p.skills[sid]) throw new Error(`${pid} 已有 ${sid}`);
  const sk = db.skills.find((s) => s.id === sid);
  if (!sk || sk.cat !== "软技能") throw new Error("not a soft skill: " + sid);
  p.skills[sid] = {
    resumeLevel: 2,
    status: "verified",
    self,
    leader,
    ev: [{ t: "绩效", d: "2026-12-30", text }],
  };
  recalcSkill(p, sid, { source: "manual", reason: "补软技能评估（演示数据）" });
  n++;
}
console.log("added", n);

const now = new Date().toISOString();
db.audits.unshift({
  id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  at: now,
  actor: "admin",
  action: "skill.assess",
  target: "",
  detail: `补 7 名成员 × 2 项软技能评估（14 条，覆盖全部 14 项软技能；来源：O*NET 岗位软技能要素 + 360° 环评）`,
});

fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
console.log("written; audits", db.audits.length);

// 统计
const byId = Object.fromEntries(db.skills.map((s) => [s.id, s]));
const st = { verified: 0, pending: 0, self: 0 };
const lv = [0, 0, 0, 0, 0, 0, 0];
let entries = 0;
const covered = new Set();
for (const p of db.people) for (const [sid, e] of Object.entries(p.skills)) {
  entries++;
  covered.add(sid);
  st[e.status] = (st[e.status] || 0) + 1;
  lv[e.level || 0]++;
}
const evs = {};
for (const p of db.people) for (const e of Object.values(p.skills)) for (const x of e.ev || []) evs[x.t] = (evs[x.t] || 0) + 1;
const evTotal = Object.values(evs).reduce((a, b) => a + b, 0);
console.log("entries", entries, st, "levels", lv);
console.log("coverage", covered.size, "/", db.skills.length, ((covered.size / db.skills.length) * 100).toFixed(1));
console.log("avg per person", (entries / db.people.length).toFixed(1));
console.log("ev", evTotal, "avg", (evTotal / db.people.length).toFixed(1), evs);
console.log("cert rate", ((st.verified / entries) * 100).toFixed(1));
