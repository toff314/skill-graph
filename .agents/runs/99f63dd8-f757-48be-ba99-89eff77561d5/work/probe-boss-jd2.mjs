import fs from "node:fs";
const db = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const session = db.bossSession;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const cookies = (session.cookies || []).map((c) => `${c.name}=${c.value}`).join("; ");
const bst = (session.cookies || []).find((c) => c.name === "bst");
const h = {
  accept: "application/json, text/javascript, */*; q=0.01",
  "accept-language": "zh-CN,zh;q=0.9",
  referer: "https://www.zhipin.com/web/geek/job",
  "user-agent": UA,
  "x-requested-with": "XMLHttpRequest",
  traceid: "F-test",
};
if (cookies) h.cookie = cookies;
if (session.token) h.token = session.token;
if (bst) h.zp_token = bst.value;
const qs = "query=" + encodeURIComponent("架构师") + "&city=101010100&page=1&pageSize=15";
const list = (await (await fetch("https://www.zhipin.com/wapi/zpgeek/search/joblist.json?" + qs, { headers: h })).json()).zpData.jobList;
console.log("skills distribution:", list.map((x) => (x.skills || []).length).join(","));
const it = list[0];
const dqs = "securityId=" + encodeURIComponent(it.securityId) + "&lid=" + encodeURIComponent(it.lid);
const dj = await (await fetch("https://www.zhipin.com/wapi/zpgeek/job/detail.json?" + dqs, { headers: h })).json();
console.log("detail code:", dj.code, "keys:", Object.keys(dj.zpData || {}).join(", "));
const ji = dj.zpData?.jobInfo || {};
console.log("jobInfo keys:", Object.keys(ji).join(", "));
for (const k of Object.keys(ji)) { const s = JSON.stringify(ji[k]); if (/skill|技能/i.test(k) || /skill/i.test(s)) console.log("MATCH", k, "=>", s.slice(0, 600)); }
console.log("jobInfo.skills:", JSON.stringify(ji.skills));
console.log("zpData keys sample:", JSON.stringify(dj.zpData).slice(0, 1500));
