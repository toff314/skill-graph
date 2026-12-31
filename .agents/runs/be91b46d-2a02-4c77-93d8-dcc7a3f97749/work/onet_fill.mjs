// 补齐 O*NET 新功能数据：确认锚点（45 条）→ 合入岗位基线差异（qa / frontend / backend）
import fs from "node:fs";

const dbPath = "D:/work/skill-graph/server/data/db.json";
const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
const tok = Object.entries(db.sessions).find(([, v]) => v.userId === "u1")[0];
const H = { Authorization: "Bearer " + tok, "Content-Type": "application/json" };
const BASE = "http://localhost:19090";

const api = async (m, u, body) => {
  const r = await fetch(BASE + u, { method: m, headers: H, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok || j.ok === false) throw new Error(`${m} ${u} -> ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j.data ?? j;
};

const ROLE_SOC = { sec: "15-1212.00", qa: "15-1253.00", frontend: "15-1254.00", backend: "15-1252.00", ops: "15-1244.00", pm: "15-1299.09" };
const ridOf = (soc) => Object.keys(ROLE_SOC).find((r) => ROLE_SOC[r] === soc);

const a = await api("GET", "/api/onet/anchors");
console.log("before: confirmed", a.confirmed.length, "candidates", a.candidates.length);

// 选择：全部中文要素词表命中（kind skill/knowledge）+ 该岗位 roleReqs 里已有的同名技术工具
const chosen = a.candidates.filter((c) => {
  if (c.kind !== "tech") return true;
  const reqs = new Map(db.roleReqs[ridOf(c.soc)] || []);
  return reqs.has(c.skillId);
});
console.log("chosen:", chosen.length, " / candidates:", a.candidates.length);

let ok = 0;
for (const c of chosen) {
  await api("POST", "/api/onet/anchors/confirm", { skillId: c.skillId, soc: c.soc, element: c.element, kind: c.kind, source: "rule" });
  ok++;
}
console.log("confirmed:", ok);

const ov = await api("GET", "/api/onet/overview");
console.log("overview align:", JSON.stringify(ov.align));
console.log("roles:", ov.roles.map((r) => `${r.id} diffs=${r.diffs}`).join(" | "));

// 合入差异：qa / frontend / backend（ops 留 2 条差异待 COE 评审，用于界面演示）
for (const rid of ["qa", "frontend", "backend"]) {
  const b = await api("GET", `/api/onet/baseline/${rid}`);
  const ids = b.diffs.map((x) => x.skillId);
  if (!ids.length) continue;
  const out = await api("POST", `/api/onet/baseline/${rid}/apply`, { skillIds: ids });
  console.log("apply", rid, "ids", ids.join(","), "->", JSON.stringify(out));
}

const ov2 = await api("GET", "/api/onet/overview");
console.log("after align:", JSON.stringify(ov2.align));
console.log("after roles:", ov2.roles.map((r) => `${r.id} diffs=${r.diffs}`).join(" | "));
const b2 = await api("GET", "/api/onet/baseline/ops");
console.log("ops diffs:", b2.diffs.map((x) => `${x.skillId} ${x.skill} L${x.baseline} ${x.action}`).join(" | "));
