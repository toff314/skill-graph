// 给新补的 14 项软技能写 O*NET 锚点（只写各 SOC 中 Importance>=3.5 的组合，共 40 条）
import fs from "node:fs";

const dbPath = "D:/work/skill-graph/server/data/db.json";
const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
const tok = Object.entries(db.sessions).find(([, v]) => v.userId === "u1")[0];
const H = { Authorization: "Bearer " + tok, "Content-Type": "application/json" };
const BASE = "http://localhost:19090";
const api = async (m, u, body) => {
  const r = await fetch(BASE + u, { method: m, headers: H, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok || j.ok === false) throw new Error(`${m} ${u} -> ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j.data ?? j;
};

const ROLE_SOC = { sec: "15-1212.00", qa: "15-1253.00", frontend: "15-1254.00", backend: "15-1252.00", ops: "15-1244.00", pm: "15-1299.09" };
const map = JSON.parse(fs.readFileSync(new URL("./softskill_map.json", import.meta.url), "utf8"));

let n = 0;
for (const m of map) {
  for (const role of m.socs) {
    await api("POST", "/api/onet/anchors/confirm", { skillId: m.id, soc: ROLE_SOC[role], element: m.el, kind: "skill", source: "manual" });
    n++;
  }
}
console.log("confirmed anchors:", n);

const ov = await api("GET", "/api/onet/overview");
console.log("overview align:", JSON.stringify(ov.align));
console.log("roles:", ov.roles.map((r) => `${r.id} diffs=${r.diffs}`).join(" | "));
for (const rid of Object.keys(ROLE_SOC)) {
  const b = await api("GET", `/api/onet/baseline/${rid}`);
  console.log(rid, "items", b.items.length, "diffs", b.diffs.length, "|", b.diffs.map((x) => `${x.skill}(${x.kind}) L${x.baseline} ${x.action}`).join(", "));
}
