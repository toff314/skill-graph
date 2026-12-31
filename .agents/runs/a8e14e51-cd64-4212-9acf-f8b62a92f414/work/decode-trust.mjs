import fs from "node:fs";
const p = "C:/ProgramData/TrustAgent/logs/TrustAgent.log";
const buf = fs.readFileSync(p);
// 日志是 GBK 编码，按 latin1 读回来后转 GBK 解码
const text = new TextDecoder("gbk").decode(buf);
const lines = text.split(/\r?\n/).filter((l) => l.includes("jixiao"));
console.log("lines with jixiao:", lines.length);
for (const l of lines.slice(-8)) console.log(l.slice(0, 600));
