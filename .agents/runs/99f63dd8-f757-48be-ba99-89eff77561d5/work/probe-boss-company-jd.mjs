import fs from "node:fs";
const db = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const session = db.bossSession;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const cookies = (session.cookies || []).map((c) => `${c.name}=${c.value}`).join("; ");
const bst = (session.cookies || []).find((c) => c.name === "bst");
const base = { accept: "application/json, text/javascript, */*; q=0.01", "accept-language": "zh-CN,zh;q=0.9", referer: "https://www.zhipin.com/web/geek/job", "user-agent": UA, "x-requested-with": "XMLHttpRequest", traceid: "F-test" };
if (cookies) base.cookie = cookies;
if (session.token) base.token = session.token;
if (bst) base.zp_token = bst.value;
const j = await (await fetch("https://www.zhipin.com/wapi/zpgeek/search/joblist.json?query=" + encodeURIComponent("架构师") + "&city=101010100&page=1&pageSize=15", { headers: base })).json();
console.log("resp:", j.code, j.message, Object.keys(j)); const it = (j.zpData && j.zpData.jobList && j.zpData.jobList[0]) || {}; console.log("keys0:", Object.keys(it).slice(0,8).join(","));
console.log("brand:", it.brandName, "| encryptBrandId:", it.encryptBrandId, "| brandIndustry:", it.brandIndustry, "| brandScale:", it.brandScaleName);
// 试公司页
const u = "https://www.zhipin.com/gongsi/" + it.encryptBrandId + ".html";
const r = await fetch(u, { headers: { ...base, accept: "text/html" } });
console.log("gongsi page:", r.status, r.url);
const html = await r.text();
console.log("len:", html.length, "| has positions:", /在招职位|职位列表/.test(html), "| title:", (html.match(/<title>([^<]*)/) || [])[1]);
// 试 brandCode 参数
const ac = await (await fetch("https://www.zhipin.com/wapi/zpgeek/autocomplete/company.json?query=" + encodeURIComponent("奇安信"), { headers: base })).json();
const code = ac.zpData.data[0].code;
console.log("autocomplete code:", code, ac.zpData.data[0].name);
for (const p of ["brandCode", "companyCode", "brandId", "companyId"]) {
  const q = "query=&city=101010100&page=1&pageSize=15&" + p + "=" + code;
  const rj = await (await fetch("https://www.zhipin.com/wapi/zpgeek/search/joblist.json?" + q, { headers: base })).json();
  console.log(p, "=> code", rj.code, "n=", rj.zpData?.jobList?.length, "firstBrand=", rj.zpData?.jobList?.[0]?.brandName);
}

