import fs from "node:fs";
const p = "D:/work/skill-graph/server/data/db.json";
const d = JSON.parse(fs.readFileSync(p, "utf8"));
d.sessions = d.sessions || {};
d.sessions["verify-jixiao-token-001"] = { userId: "u2", at: new Date().toISOString() };
fs.writeFileSync(p, JSON.stringify(d, null, 2));
console.log("temp session added for u2 (yuanwu)");
