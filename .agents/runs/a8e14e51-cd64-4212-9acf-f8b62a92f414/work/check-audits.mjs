import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
console.log("--- latest 20 audits ---");
for (const a of (d.audits || []).slice(0, 20)) console.log(a.at, a.actor, a.action, a.target, "|", String(a.detail).slice(0, 160));
console.log("db mtime", fs.statSync("D:/work/skill-graph/server/data/db.json").mtime.toISOString());
