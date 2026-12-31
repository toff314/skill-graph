const fs = require("fs");
const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const outFile = process.argv[3];
const okBody = (x) => (x && x.status === 200 && x.body && x.body.code === "0" ? x.body.data : null);
const participant = okBody(raw.participant) || {};
const detail = okBody(raw.detail) || {};
const sup = okBody(raw.sup) || {};
const team = okBody(raw.team) || {};
const periods = okBody(raw.periods) || [];
const period = (periods[0] && periods[0].id) || 83;
const out = {
  period,
  periodName: (periods[0] && periods[0].name) || "",
  fetchedAt: new Date().toISOString(),
  source: "jixiao.qianxin-inc.cn (authorization via 奇安信可信浏览器)",
  participant: { name: participant.name || "", email: participant.email || "", sold: participant.sold || {} },
  detail: { workResult: detail.workResult || [], processManagement: detail.processManagement || [] },
  superiorIndicators: { staff: sup.staff || {}, superIndicators: sup.superIndicators || [] },
  team: team.items || [],
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2), "utf8");
console.log("period", out.period, out.periodName, "| name", out.participant.name, "| unit", out.participant.sold.unitFullName, "| superior", out.participant.sold.superiorName);
console.log("workResult", out.detail.workResult.length, "processManagement", out.detail.processManagement.length, "superIndicators", out.superiorIndicators.superIndicators.length, "team", out.team.length);
