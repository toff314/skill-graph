import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const harPath = path.join(os.homedir(), "Downloads", "jixiao.qianxin-inc.cn.har");
const har = JSON.parse(fs.readFileSync(harPath, "utf8"));
const entries = (har.log && har.log.entries) || [];
console.log("entries:", entries.length);
for (const e of entries) {
  const u = e.request.url;
  if (!/\/api\//i.test(u)) continue;
  const m = e.request.method;
  let body = (e.response && e.response.content && e.response.content.text) || "";
  let keys = "";
  try { const j = JSON.parse(body); keys = Object.keys(j || {}).join(","); if (j && j.data && typeof j.data === "object") keys += " | data:" + (Array.isArray(j.data) ? `array(${j.data.length})` : Object.keys(j.data).slice(0, 10).join(",")); body = JSON.stringify(j).slice(0, 180); } catch { body = body.slice(0, 120); }
  console.log(`${m} ${e.response.status} ${u} :: ${keys} :: ${body}`);
}
