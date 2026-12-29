import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const TENANTS_DIR = path.join(__dirname, "data", "tenants");

export function defaultTenantId() {
  return process.env.SKILLGRAPH_TENANT || "qianxin";
}

export function listTenants() {
  if (!fs.existsSync(TENANTS_DIR)) return [];
  return fs
    .readdirSync(TENANTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function readJson(dir, file, fallback) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`租户缺少文件：${p}`);
  }
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

/**
 * 租户 = 一个公司目录（server/data/tenants/<id>/）：
 *   tenant.json          公司元信息（名称/组织/考核期）
 *   dictionary.json      技能词典（categories / levels / skills）
 *   roles.json           岗位与岗位技能矩阵
 *   grade-standards.json 职级标准（可选）
 *   evidence-sources.json 证据源（绩效系统 / 工时系统 / Git / 知识库 / 简历…）
 *   people.json / projects.json / perf.json  演示数据（可选）
 *   users.json           账号（用户名 / 角色 / 关联人员 personId）
 * 引擎代码只读这份合并后的结构，不再写死任何公司名。
 */
export function loadTenant(id = defaultTenantId()) {
  const dir = path.join(TENANTS_DIR, id);
  if (!fs.existsSync(dir)) {
    throw new Error(`未知租户：${id}（可用：${listTenants().join(", ")}）`);
  }
  const tenant = readJson(dir, "tenant.json");
  const dict = readJson(dir, "dictionary.json");
  const roles = readJson(dir, "roles.json");
  const grade = readJson(dir, "grade-standards.json", {});
  const ev = readJson(dir, "evidence-sources.json", {});
  const people = readJson(dir, "people.json", { people: [] });
  const projects = readJson(dir, "projects.json", { projects: [] });
  const perf = readJson(dir, "perf.json", { perf: {} });
  const users = readJson(dir, "users.json", { users: [] });
  const plugins = readJson(dir, "plugins.json", { installed: [] });

  return {
    meta: {
      ...tenant,
      tenant: { id: tenant.id || id, name: tenant.name || id },
      evidenceSources: ev.evidenceSources || [],
      gradeBands: grade.gradeBands || [],
      gradeNote: grade.gradeNote || "",
      gradeStandards: grade.gradeStandards || {},
    },
    categories: dict.categories || [],
    levels: dict.levels || [],
    skills: dict.skills || [],
    roles: roles.roles || [],
    roleReqs: roles.roleReqs || {},
    people: people.people || [],
    projects: projects.projects || [],
    perf: perf.perf || {},
    users: users.users || [],
    sessions: {},
    pluginInstalled: plugins.installed || [],
    jds: [],
    llm: { baseUrl: "", apiKey: "", model: "" },
    interestResult: null,
    audits: [],
    skillCandidates: [],
  };
}
