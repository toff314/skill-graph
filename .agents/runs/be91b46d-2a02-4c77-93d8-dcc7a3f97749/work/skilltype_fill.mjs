// 给 89 项技能打 type（O*NET 三型：技术 / 知识 / 技能）→ 写 db.json；并核对与 onetAlign.kind 一致
import fs from "node:fs";

const dbPath = "D:/work/skill-graph/server/data/db.json";
const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
if (db.skills.some((s) => s.type)) throw new Error("已经有 type 了");

const T = {
  技术: [
    "SK01", "SK03", "SK04", "SK05", "SK08", "SK09", "SK10", "SK11", "SK18", "SK19", "SK20", "SK21", "SK22",
    "SK29", "SK32", "SK34", "SK44", "SK46", "SK47", "SK48", "SK49", "SK50", "SK51", "SK52", "SK53", "SK57",
    "SK59", "SK60", "SK61", "SK64", "SK65", "SK66", "SK67", "SK68", "SK69", "SK70", "SK77", "SK78", "SK79", "SK80",
  ],
  知识: [
    "SK16", "SK23", "SK24", "SK26", "SK27", "SK28", "SK33", "SK35", "SK39", "SK41", "SK42", "SK45", "SK54",
    "SK55", "SK62", "SK72", "SK73", "SK75", "SK82", "SK83",
  ],
  技能: [
    "SK25", "SK30", "SK31", "SK36", "SK37", "SK38", "SK40", "SK56", "SK58", "SK63", "SK71", "SK74", "SK76",
    "SK81", "SK84",
    "SK85", "SK86", "SK87", "SK88", "SK89", "SK90", "SK91", "SK92", "SK93", "SK94", "SK95", "SK96", "SK97", "SK98",
  ],
};

const map = new Map();
for (const [t, ids] of Object.entries(T)) for (const id of ids) map.set(id, t);

const ids = db.skills.map((s) => s.id);
const missing = ids.filter((id) => !map.has(id));
const extra = [...map.keys()].filter((id) => !ids.includes(id));
console.log("skills", ids.length, "mapped", map.size, "missing", missing, "extra", extra);
if (missing.length || extra.length) throw new Error("type 映射不完整");

// 与 O*NET 锚点的 kind 一致性：tech→技术, skill→技能, knowledge→知识
const KIND2TYPE = { tech: "技术", skill: "技能", knowledge: "知识" };
const bad = [];
for (const s of db.skills) {
  const kinds = new Set((db.onetAlign || []).filter((a) => a.skillId === s.id).map((a) => a.kind));
  for (const k of kinds) if (KIND2TYPE[k] !== map.get(s.id)) bad.push(`${s.id} ${s.name}: type=${map.get(s.id)} 但锚点 kind=${k}`);
}
console.log("kind 不一致:", bad.length, bad.slice(0, 20));
if (bad.length) throw new Error("type 与 O*NET 锚点 kind 不一致");

for (const s of db.skills) s.type = map.get(s.id);

const cnt = {};
for (const s of db.skills) cnt[s.type] = (cnt[s.type] || 0) + 1;
console.log("类型分布", cnt);

const now = new Date().toISOString();
db.audits.unshift({
  id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  at: now,
  actor: "admin",
  action: "skill.type.set",
  target: "",
  detail: `89 项技能按 O*NET 三型打类型：技术 ${cnt["技术"]} / 知识 ${cnt["知识"]} / 技能 ${cnt["技能"]}`,
});
fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
console.log("written; audits", db.audits.length);
