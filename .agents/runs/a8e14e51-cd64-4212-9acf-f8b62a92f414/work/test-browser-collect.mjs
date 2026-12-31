import fs from "node:fs";
import { collectJixiaoViaBrowser } from "file:///D:/work/skill-graph/server/collect.js";
const d = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const p = d.people.find((x) => x.id === "p1");
const t0 = Date.now();
try {
  const r = await collectJixiaoViaBrowser(p.creds.jixiaoToken, d.pluginConfig.jixiao.baseUrl);
  console.log("OK", Date.now() - t0, "ms");
  console.log(JSON.stringify({ period: r.period, periodName: r.periodName, status: r.status, statusLabel: r.statusLabel, unit: r.unit, superior: r.superior && r.superior.name, my: (r.myIndicators || []).length, sup: (r.superiorIndicators || []).length, teamTotal: r.teamTotal, sample: (r.myIndicators || [])[0] }));
} catch (e) {
  console.log("ERR", Date.now() - t0, "ms:", e && e.message ? e.message : e);
}
