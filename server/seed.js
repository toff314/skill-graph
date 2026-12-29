import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTenant, defaultTenantId } from "./tenant.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function dbFileFor(tenantId = defaultTenantId()) {
  if (process.env.SKILLGRAPH_DB) return process.env.SKILLGRAPH_DB;
  return path.join(__dirname, "data", tenantId === "qianxin" ? "db.json" : `db.${tenantId}.json`);
}

export function loadSeed(tenantId = defaultTenantId()) {
  return loadTenant(tenantId);
}

export function resetDb(file = dbFileFor()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(loadSeed(), null, 2));
  return file;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes("--reset")) {
  console.log("reset ->", resetDb());
}
