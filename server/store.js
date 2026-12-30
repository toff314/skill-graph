import fs from "node:fs";
import path from "node:path";
import { loadSeed } from "./seed.js";
import { hashPassword } from "./auth.js";
import { ensureStandards, ensureRoles } from "./standards.js";

/**
 * 简单的 JSON 文件存储：单进程、原子写（tmp + rename）。
 * 生产可换 PostgreSQL / SQLite，接口保持不变。
 */
function normalizeData(d) {
  d.audits = d.audits || [];
  d.skillCandidates = d.skillCandidates || [];
  d.pluginConfig = d.pluginConfig || {};
  d.pluginInstalled = d.pluginInstalled || [];
  d.jds = d.jds || [];
  d.xpEvents = d.xpEvents || [];
  d.companies = d.companies || [];
  d.strategyPlans = d.strategyPlans || [];
  ensureStandards(d);
  ensureRoles(d);
  // 组织树：首次加载时把 people[].unit 去重升级成顶层节点，并回填 person.orgId
  if (!Array.isArray(d.orgs)) {
    d.orgs = [];
    const byName = new Map();
    for (const p of d.people || []) {
      const u = String(p.unit || "").trim();
      if (!u) continue;
      if (!byName.has(u)) {
        const id = `ORG${byName.size + 1}`;
        byName.set(u, id);
        d.orgs.push({ id, name: u, parentId: null, leaderId: null, order: byName.size + 1 });
      }
      if (!p.orgId) p.orgId = byName.get(u);
    }
  }
  d.llm = d.llm || { baseUrl: "", apiKey: "", model: "" };
  d.users = d.users || [];
  d.sessions = d.sessions || {};
  if (d.interestResult === undefined) d.interestResult = null;
  // 种子用户里有明文 password → 转成 salt/hash（只在没有 hash 时转换）
  d.users.forEach((u) => {
    if (u.password && !u.hash) {
      const { salt, hash } = hashPassword(u.password);
      u.salt = salt;
      u.hash = hash;
      delete u.password;
    }
    if (u.personId === undefined) u.personId = null;
  });
  (d.projects || []).forEach((p) => {
    p.need = p.need || [];
    p.team = p.team || [];
    if (p.description === undefined) p.description = "";
  });
  if (d.perf && Array.isArray(d.perf.skillSuggestions)) {
    d.perf.skillSuggestions.forEach((s) => {
      if (!s.status) s.status = "pending";
    });
  }
  return d;
}

export function createStore(file) {
  let data;

  function persist(d) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, file);
  }

  if (fs.existsSync(file)) {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } else {
    data = loadSeed();
    persist(data);
  }
  data = normalizeData(data);

  return {
    get data() {
      return data;
    },
    save() {
      persist(data);
    },
    reset() {
      data = normalizeData(loadSeed());
      persist(data);
    },
    /** 整体替换（供 /api/import 使用） */
    replace(next) {
      data = normalizeData(next);
      persist(data);
    },
    audit(actor, action, target, detail) {
      data.audits.unshift({
        id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        actor: actor || "系统",
        action,
        target: target || "",
        detail: detail || "",
      });
      if (data.audits.length > 300) data.audits.length = 300;
      persist(data);
    },
  };
}
