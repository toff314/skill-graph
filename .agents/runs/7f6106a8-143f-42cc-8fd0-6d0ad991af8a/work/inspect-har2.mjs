import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const harPath = path.join(os.homedir(), "Downloads", "jixiao.qianxin-inc.cn.har");
const har = JSON.parse(fs.readFileSync(harPath, "utf8"));
const entries = (har.log && har.log.entries) || [];
const out = [];
for (const e of entries) {
  const u = e.request.url;
  if (!/\/api\//i.test(u)) continue;
  const hdrs = (e.request.headers || []).map((h) => h.name);
  out.push({ url: u, method: e.request.method, headers: hdrs, postData: e.request.postData ? e.request.postData.text : undefined });
}
for (const o of out) console.log(o.method, o.url.replace("https://jixiao.qianxin-inc.cn", ""), "| headers:", o.headers.join(","), "| body:", (o.postData || "").slice(0, 200));
// dump participant & detail full json
for (const e of entries) {
  const u = e.request.url;
  if (u.includes("my-review-participant")) {
    const j = JSON.parse(e.response.content.text);
    console.log("\n=== participant data ===\n", JSON.stringify(j.data, null, 1).slice(0, 2500));
  }
  if (u.includes("my-solid-participant-detail")) {
    const j = JSON.parse(e.response.content.text);
    console.log("\n=== detail data keys ===\n", Object.keys(j.data || {}), "\nworkResult[0]:", JSON.stringify((j.data.workResult || [])[0], null, 1).slice(0, 1200), "\nprocessManagement[0]:", JSON.stringify((j.data.processManagement || [])[0], null, 1).slice(0, 1200), "\nnodeList:", JSON.stringify(j.data.nodeList || null).slice(0, 500), "\nsuperiorId:", j.data.superiorId);
  }
  if (u.includes("my-team-member")) {
    const j = JSON.parse(e.response.content.text);
    console.log("\n=== team data ===\n total:", j.data.total, "| item[0] keys:", Object.keys((j.data.items || [])[0] || {}).join(","));
  }
  if (u.includes("my-super-indicator")) {
    const j = JSON.parse(e.response.content.text);
    console.log("\n=== sup data ===\n staff:", JSON.stringify(j.data.staff), "\n superIndicators[0] keys:", Object.keys((j.data.superIndicators || [])[0] || {}).join(","));
  }
}
