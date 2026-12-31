import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const hits = (d.audits || []).filter((a) => /neo4j/i.test(a.action + a.detail));
console.log("neo4j audits:", hits.slice(0, 10).map((a) => a.at + " " + a.actor + " " + a.action + " " + a.detail));
const cfg = d.pluginConfig.neo4j;
try {
  const r = await fetch(cfg.uri.replace(/\/+$/, "") + "/", { signal: AbortSignal.timeout(5000) });
  console.log("neo4j http:", r.status);
} catch (e) {
  console.log("neo4j err:", e.message, e.cause && (e.cause.code || e.cause.message));
}
