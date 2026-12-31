import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const users = Object.fromEntries((d.users || []).map((u) => [u.id, u]));
const sess = Object.entries(d.sessions || {}).map(([tok, s]) => ({ tok: tok.slice(0, 6) + "…", userId: s.userId, username: users[s.userId] && users[s.userId].username, role: users[s.userId] && users[s.userId].role, personId: users[s.userId] && users[s.userId].personId, at: s.at }));
console.log(sess);
const u2 = Object.entries(d.sessions || {}).find(([, s]) => s.userId === "u2");
if (u2) {
  const r = await fetch("http://127.0.0.1:19090/api/bootstrap", { headers: { Authorization: "Bearer " + u2[0] } });
  const j = await r.json();
  console.log("bootstrap status", r.status, "perf:", JSON.stringify(j.data && j.data.perf && { period: j.data.perf.period, status: j.data.perf.status, superior: j.data.perf.superior, my: (j.data.perf.myIndicators || []).length, sup: (j.data.perf.superiorIndicators || []).length, stages: (j.data.perf.stages || []).map((s) => s.name + ":" + s.status) }));
}
