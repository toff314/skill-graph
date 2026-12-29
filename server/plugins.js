/**
 * 插件注册表：扫描 plugins/<id>/plugin.json，读取租户的安装列表。
 * 标准见 plugins/README.md。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PLUGINS_DIR = path.join(__dirname, "..", "plugins");
const TENANTS_DIR = path.join(__dirname, "data", "tenants");

export function listPlugins() {
  if (!fs.existsSync(PLUGINS_DIR)) return [];
  const out = [];
  for (const d of fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith("_") || d.name.startsWith(".")) continue;
    const f = path.join(PLUGINS_DIR, d.name, "plugin.json");
    if (!fs.existsSync(f)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(f, "utf8"));
      out.push({ ...m, dir: d.name });
    } catch {
      // 清单损坏的插件跳过，不影响其它插件
    }
  }
  return out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

function tenantFile(tenantId) {
  return path.join(TENANTS_DIR, tenantId, "plugins.json");
}

export function readTenantInstalled(tenantId) {
  try {
    const j = JSON.parse(fs.readFileSync(tenantFile(tenantId), "utf8"));
    return Array.isArray(j.installed) ? j.installed : [];
  } catch {
    return [];
  }
}

export function writeTenantInstalled(tenantId, installed) {
  const ids = [...new Set((installed || []).map((x) => String(x).trim()).filter(Boolean))];
  const known = new Set(listPlugins().map((p) => p.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`未知插件：${unknown.join(", ")}`);
  fs.mkdirSync(path.join(TENANTS_DIR, tenantId), { recursive: true });
  fs.writeFileSync(tenantFile(tenantId), JSON.stringify({ installed: ids }, null, 2) + "\n");
  return ids;
}

export function pluginsForTenant(tenantId) {
  const installed = readTenantInstalled(tenantId);
  return listPlugins().map((p) => ({
    ...p,
    installed: installed.includes(p.id),
    compatible: !p.tenants || p.tenants.includes("*") || p.tenants.includes(tenantId),
  }));
}
