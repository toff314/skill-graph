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
const resp = await fetch("https://www.zhipin.com/wapi/zpgeek/search/joblist.json?" + qs, { headers: h, signal: AbortSignal.timeout(30000) });
const j = await resp.json();
console.log("code:", j.code, "msg:", j.message, "n:", j.zpData?.jobList?.length);
if (j.zpData?.jobList?.[0]) {
  const it = j.zpData.jobList[0];
  console.log("keys:", Object.keys(it).join(", "));
  console.log("skills field:", JSON.stringify(it.skills));
  for (const k of ["jobLabels", "skills", "welfareList", "jobName", "brandName"]) console.log(k, "=>", JSON.stringify(it[k]));
} else {
  console.log(JSON.stringify(j).slice(0, 800));
}
