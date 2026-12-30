#!/usr/bin/env node
/**
 * 下载 O*NET 离线数据库 CSV（免费 · CC BY 4.0）到 server/data/onet/
 * 用法：npm run onet:fetch   （ONET_DB_VERSION 可覆盖版本，如 31_1）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(__dirname, "..", "server", "data", "onet");
const version = process.env.ONET_DB_VERSION || "31_1";
const base = `https://www.onetcenter.org/dl_files/database/db_${version}_csv/`;
const files = [
  "occupation_data.csv",
  "essential_skills.csv",
  "transferable_skills.csv",
  "knowledge.csv",
  "software_skills.csv",
  "task_statements.csv",
  "career_interest_types.csv",
  "work_activities.csv",
];

fs.mkdirSync(dir, { recursive: true });
console.log(`O*NET ${version} → ${dir}`);

for (const f of files) {
  const url = base + f;
  const out = path.join(dir, f);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) {
    console.log(`  ↷ ${f}  已存在，跳过`);
    continue;
  }
  const resp = await fetch(url);
  if (!resp.ok) {
    console.error(`下载失败 ${f}: HTTP ${resp.status}`);
    process.exitCode = 1;
    continue;
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(out, buf);
  console.log(`  ✔ ${f}  ${(buf.length / 1024 / 1024).toFixed(1)}MB`);
}
console.log("完成。来源：O*NET Resource Center（U.S. Department of Labor）· CC BY 4.0");
