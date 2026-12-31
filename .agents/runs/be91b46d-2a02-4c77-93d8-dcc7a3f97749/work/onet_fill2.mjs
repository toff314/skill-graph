// 复现用户在界面上的点击：确认剩余 64 条锚点候选 → 前端岗位基线合入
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

const a = await api("GET", "/api/onet/anchors");
console.log("before: confirmed", a.confirmed.length, "candidates", a.candidates.length);
let n = 0;
for (const c of a.candidates) {
  await api("POST", "/api/onet/anchors/confirm", { skillId: c.skillId, soc: c.soc, element: c.element, kind: c.kind, source: c.source || "rule" });
  n++;
}
console.log("confirmed remaining:", n);

const ov = await api("GET", "/api/onet/overview");
console.log("overview align:", JSON.stringify(ov.align));
console.log("roles:", ov.roles.map((r) => `${r.id} diffs=${r.diffs}`).join(" | "));

const b = await api("GET", "/api/onet/baseline/frontend");
const ids = b.diffs.map((x) => x.skillId);
console.log("frontend diffs:", b.diffs.map((x) => `${x.skillId} ${x.skill} L${x.baseline} ${x.action}`).join(" | "));
const out = await api("POST", "/api/onet/baseline/frontend/apply", { skillIds: ids });
console.log("apply frontend:", JSON.stringify(out));

const ov2 = await api("GET", "/api/onet/overview");
console.log("after align:", JSON.stringify(ov2.align));
console.log("after roles:", ov2.roles.map((r) => `${r.id} diffs=${r.diffs}`).join(" | "));
