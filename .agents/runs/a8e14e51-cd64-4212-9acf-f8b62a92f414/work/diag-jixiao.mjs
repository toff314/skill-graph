import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const p = d.people.find(x => x.id === "p1");
const base = d.pluginConfig.jixiao.baseUrl.replace(/\/+$/, "");
const url = `${base}/api/performance/person/my-review-periods?status=MakingIndicators,Ongoing`;
console.log("GET", url);
try {
  const r = await fetch(url, { headers: { authorization: p.creds.jixiaoToken, appid: "889ca1b6-803a-4140-b5ab-ebf927f37a5f" }, signal: AbortSignal.timeout(15000) });
  console.log("status", r.status);
  console.log((await r.text()).slice(0, 300));
} catch (e) {
  console.log("ERR", e.message, "| cause:", e.cause && (e.cause.code || e.cause.message || String(e.cause)));
}
