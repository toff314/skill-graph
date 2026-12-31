import fs from "node:fs";
const p = "C:/ProgramData/TrustAgent/logs/TrustAgent.log";
const text = new TextDecoder("gbk").decode(fs.readFileSync(p));
const lines = text.split(/\r?\n/);
const jx = lines.filter((l) => l.includes("jixiao"));
const allow = jx.filter((l) => l.includes('"status":"allow"'));
const deny = jx.filter((l) => l.includes('"status":"deny"'));
console.log("jixiao lines", jx.length, "allow", allow.length, "deny", deny.length);
console.log("first allow:", (allow[0] || "").slice(0, 400));
console.log("last allow:", (allow[allow.length - 1] || "").slice(0, 400));
// 不同时段 deny / allow 的时间分布
const times = (arr) => arr.map((l) => l.slice(0, 19)).slice(-5);
console.log("deny times:", times(deny));
console.log("allow times:", times(allow));
// app_uuid 对照：看看 allow 与 deny 的 app_uuid 是否不同
const uuid = (arr) => [...new Set(arr.map((l) => (l.match(/"app_uuid":"([^"]+)"/) || [])[1]))];
console.log("deny uuids", uuid(deny), "allow uuids", uuid(allow));
