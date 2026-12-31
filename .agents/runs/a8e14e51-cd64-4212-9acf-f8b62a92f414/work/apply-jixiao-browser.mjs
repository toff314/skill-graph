/**
 * 一次性：用可信浏览器通道给 p1 采一次绩效，走 applyCollected（写 person.jixiao + 绩效技能证据），直接写 db.json。
 * 运行前先停服务。
 */
import fs from "node:fs";
import { collectJixiaoViaBrowser, applyCollected } from "file:///D:/work/skill-graph/server/collect.js";

const DB = "D:/work/skill-graph/server/data/db.json";
const d = JSON.parse(fs.readFileSync(DB, "utf8"));
const p = d.people.find((x) => x.id === "p1");
const jx = await collectJixiaoViaBrowser(p.creds.jixiaoToken, d.pluginConfig.jixiao.baseUrl);
const out = applyCollected(d, p, { jixiao: jx });
console.log("collect result:", JSON.stringify(out.jixiao));
console.log("person.jixiao:", JSON.stringify({
  periodName: p.jixiao.periodName,
  status: p.jixiao.status,
  superior: p.jixiao.superior,
  unit: p.jixiao.unit,
  myIndicators: p.jixiao.myIndicators.length,
  superiorIndicators: p.jixiao.superiorIndicators.length,
  teamTotal: p.jixiao.teamTotal,
}));
d.audits = d.audits || [];
d.audits.unshift({
  id: `A${Date.now().toString(36)}jx`,
  at: new Date().toISOString(),
  actor: "yuanwu",
  action: "jixiao.collect",
  target: "p1",
  detail: `${p.jixiao.periodName} · ${p.jixiao.myIndicators.length} 条我的指标 / ${p.jixiao.superiorIndicators.length} 条上级指标`,
});
fs.writeFileSync(DB, JSON.stringify(d, null, 2));
console.log("已写回", DB);
