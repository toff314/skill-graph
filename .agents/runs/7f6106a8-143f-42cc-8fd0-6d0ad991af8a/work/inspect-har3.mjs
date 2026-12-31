import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const har = JSON.parse(fs.readFileSync(path.join(os.homedir(), "Downloads", "jixiao.qianxin-inc.cn.har"), "utf8"));
const e = har.log.entries.find((x) => x.request.url.includes("my-review-participant"));
console.log("appid:", JSON.stringify((e.request.headers || []).find((h) => h.name === "appid")));
console.log("user-agent:", JSON.stringify((e.request.headers || []).find((h) => h.name === "user-agent")));
console.log("cookies:", JSON.stringify((e.request.cookies || []).map((c) => c.name)));
