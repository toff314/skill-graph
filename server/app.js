import express from "express";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";
import { rankCandidates, computeGaps, autoPick } from "./matching.js";
import { suggestProjectSkills, KEYWORD_HINTS } from "./ai.js";
import { ROLE_DEFS, can } from "./permissions.js";
import { loadInterest } from "./interest.js";
import { ROLE_SOC, onetTotals, roleBaseline, applyBaseline, ruleAnchorCandidates, onetInterestCode, getOnet } from "./onet.js";
import { pluginsForTenant, normalizeInstalled } from "./plugins.js";
import { peopleForRole, activePeople, orgScopePeople, orgSubtreeIds } from "./visibility.js";
import { analyzeResumeWithLlm, extractResumeText } from "./resume.js";
import { hashPassword, verifyPassword, newToken, publicUser } from "./auth.js";
import { analyzeJds, analyzeJdsWithLlm, applyJdAnalysis, categoryOfKeyword, ensureCategory, extractJdSkillsWithLlm } from "./jd.js";
import { dedupeSkills, mergeSkills, standardizeSkillsWithLlm, findSkillByName } from "./standards.js";
import { skillNameError } from "./skillname.js";
import { findSimilarSkill, rememberAlias } from "./skillgrep.js";
import { fetchTengyunDepartments, applyDepartmentsToOrgs } from "./orgsync.js";
import { suggestPlanItems, planWithProgress } from "./strategy.js";
import { recalcAll, recalcPerson, recalcSkill, bossStats, killBoss, teamStrategy } from "./xp.js";
import { buildRelations, syncNeo4j } from "./neo4j.js";
import { playerLevel, achievements, quests, leaderboard } from "./game.js";
import { searchBossJd, searchBossCompanies } from "./bossjd.js";
import { collectForPerson } from "./collect.js";
import { startBossQrLogin, pollBossQrLogin, closeBossLogin, startBossSmsLogin, verifyBossSmsLogin } from "./bosslogin.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const execFileAsync = promisify(execFile);

/** 执行插件的安装命令（例如 onet：npm run onet:fetch → 下载到默认目录 server/data/onet） */
async function runInstallCommand(command, timeout = 180000) {
  const [cmd, ...args] = String(command || "").trim().split(/\s+/).filter(Boolean);
  if (!cmd) return "";
  const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: REPO_ROOT, timeout, maxBuffer: 16 * 1024 * 1024 });
  return `${stdout || ""}${stderr || ""}`;
}

const ok = (res, data) => res.json({ ok: true, data });
const fail = (res, status, code, message) => res.status(status).json({ ok: false, error: { code, message } });

function zodMessage(error) {
  return error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

function nextSkillId(skills) {
  let n = skills.length + 1;
  while (skills.some((s) => s.id === `SK${String(n).padStart(2, "0")}`)) n++;
  return `SK${String(n).padStart(2, "0")}`;
}

function nextProjectId(projects) {
  let n = projects.length + 1;
  while (projects.some((p) => p.id === `P-NEW${n}`)) n++;
  return `P-NEW${n}`;
}

const needSchema = z.object({
  skill: z.string().min(1),
  min: z.number().int().min(1).max(5),
  count: z.number().int().min(1).max(9),
});
const needsSchema = z.object({ need: z.array(needSchema).max(30) });
const projectCreateSchema = z.object({
  name: z.string().trim().min(1, "项目名称必填").max(80),
  status: z.string().trim().max(20).optional(),
  description: z.string().max(2000).optional(),
});
const projectUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  status: z.string().trim().max(20).optional(),
  description: z.string().max(2000).optional(),
});
const SKILL_TYPES = ["技术", "知识", "技能"]; // O*NET 三型：Software Skills / Knowledge / Skills
const skillCreateSchema = z.object({
  name: z.string().trim().min(1, "技能名称必填").max(60),
  cat: z.string().trim().min(1, "类别必填").max(30),
  def: z.string().trim().min(1, "定义必填").max(300),
  type: z.enum(SKILL_TYPES).optional(),
  src: z.array(z.string()).max(6).optional(),
});
const skillUpdateSchema = skillCreateSchema.partial();

function validateImportBundle(b) {
  const errs = [];
  if (!b || typeof b !== "object") return ["导入内容必须是 JSON 对象"];
  for (const k of ["meta", "categories", "levels", "skills", "roles", "roleReqs", "people", "projects"]) {
    if (b[k] === undefined) errs.push(`缺少字段：${k}`);
  }
  if (errs.length) return errs;
  if (!Array.isArray(b.skills) || !b.skills.length) errs.push("skills 不能为空");
  if (!Array.isArray(b.categories) || !b.categories.length) errs.push("categories 不能为空");
  if (!Array.isArray(b.people)) errs.push("people 必须是数组");
  if (!Array.isArray(b.projects)) errs.push("projects 必须是数组");
  if (errs.length) return errs;
  const skillIds = new Set(b.skills.map((s) => s && s.id).filter(Boolean));
  for (const s of b.skills) if (!s || !s.id || !s.name) errs.push("技能缺少 id/name");
  for (const [rid, list] of Object.entries(b.roleReqs || {})) {
    for (const pair of list || []) {
      const sid = Array.isArray(pair) ? pair[0] : pair && pair.skill;
      if (!skillIds.has(sid)) errs.push(`roleReqs ${rid} 引用了未知技能 ${sid}`);
    }
  }
  for (const p of b.people || []) {
    if (!p || !p.id || !p.name) errs.push("成员缺少 id/name");
    for (const sid of Object.keys((p && p.skills) || {})) {
      if (!skillIds.has(sid)) errs.push(`成员 ${p && p.name} 引用了未知技能 ${sid}`);
    }
  }
  for (const pr of b.projects || []) {
    for (const n of (pr && pr.need) || []) {
      if (!skillIds.has(n.skill)) errs.push(`项目 ${pr && pr.name} 引用了未知技能 ${n.skill}`);
    }
  }
  return [...new Set(errs)].slice(0, 10);
}

/**
 * 绩效闭环页数据：租户 perf（过程记录 / 复盘 / AI 建议…）+ 当前账号本人采集到的绩效系统数据（考核期 / 我的指标 / 上级指标）。
 * 没采到 jixiao（未配置 / 采集失败）就原样返回租户 perf。
 */
export function perfForAccount(d, account) {
  const base = d.perf || {};
  // 绩效反馈：员工只看给自己的；主管 / HR / COE / 管理员看全部
  const allFb = Array.isArray(base.feedback) ? base.feedback : [];
  const isHr = ["manager", "hrbp", "coe", "admin"].includes(account && account.role);
  const feedback = isHr ? allFb : allFb.filter((f) => f && f.to === (account && account.personId));
  const person = (d.people || []).find((p) => p.id === (account && account.personId));
  const jx = person && person.jixiao;
  if (!jx) return { ...base, feedback };
  const norm = (list) =>
    (Array.isArray(list) ? list : []).map((x) => ({
      title: String((x && x.title) || ""),
      content: String((x && x.content) || ""),
      weight: Number(x && (x.weight ?? x.proportion)) || 0,
      ...(x && x.type ? { type: x.type } : {}),
    }));
  const myIndicators = norm(jx.myIndicators);
  const superiorIndicators = norm(jx.superiorIndicators);
  const checkins = base.checkins || [];
  // jixiao 的 statusLabel 可能是占位横线（——）→ 用状态码中文映射
  const STATUS_CN = { MakingIndicators: "制定指标中", Ongoing: "进行中", SelfReview: "自评中", Finish: "已结束" };
  const statusText = (jx.statusLabel && /[^\s—\-–]/.test(jx.statusLabel) ? jx.statusLabel : "") || STATUS_CN[jx.status] || jx.status || base.status || "";
  const workEvidence = base.workEvidence || [];
  const stages =
    Array.isArray(base.stages) && base.stages.length
      ? base.stages
      : [
          { k: "goal", name: "目标制定", status: myIndicators.length ? "done" : "todo", desc: `上级指标 ${superiorIndicators.length} 条 → 我的指标 ${myIndicators.length} 条` },
          { k: "process", name: "过程管理", status: checkins.length ? "doing" : "todo", desc: `${checkins.length} 次过程记录 · ${workEvidence.length} 条证据` },
          { k: "review", name: "考核", status: "todo", desc: `绩效系统状态：${statusText || "—"}` },
          { k: "retro", name: "复盘", status: base.retroNote ? "doing" : "todo", desc: base.retroNote ? "已填写面谈记录" : "绩效面谈、差距分析、下期目标未开始" },
        ];
  return {
    ...base,
    feedback,
    period: jx.periodName || base.period || "",
    periodId: jx.period ?? base.periodId,
    status: statusText,
    superior: jx.superior || base.superior || "",
    myIndicators: myIndicators.length ? myIndicators : base.myIndicators || [],
    superiorIndicators: superiorIndicators.length ? superiorIndicators : base.superiorIndicators || [],
    stages,
  };
}

export function createApp(store) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10mb" }));

  // 登录态：Authorization: Bearer <token> → req.account / req.roleId / req.user（/api 下除公开接口外都必须登录）
  const PUBLIC_PATHS = new Set(["/api/health", "/api/auth/login", "/api/auth/register"]);
  app.use((req, res, next) => {
    if (!req.path.startsWith("/api/")) return next();
    if (PUBLIC_PATHS.has(req.path)) return next();
    const token = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const sess = token && (store.data.sessions || {})[token];
    const account = sess && (store.data.users || []).find((u) => u.id === sess.userId);
    if (!account) return fail(res, 401, "UNAUTHORIZED", "未登录或登录已失效");
    if (account.archived) return fail(res, 401, "UNAUTHORIZED", "账号已归档，请联系管理员");
    req.account = account;
    req.actor = account.username;
    req.roleId = account.role;
    req.user = ROLE_DEFS.find((r) => r.id === account.role) || ROLE_DEFS[0];
    next();
  });

  const requirePerm = (perm) => (req, res, next) => {
    if (!can(req.roleId, perm)) {
      return fail(res, 403, "FORBIDDEN", `当前角色（${req.user.name}）没有「${perm}」权限`);
    }
    next();
  };

  // ---------------- LLM 配置（系统 → 模型配置；页面配置优先于环境变量） ----------------
  function llmConfigured(llm) {
    const c = llm || {};
    const token = c.apiKey || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY;
    const base = c.baseUrl || process.env.ANTHROPIC_BASE_URL;
    return !!(token && base);
  }

  app.get("/api/settings/llm", requirePerm("*"), (req, res) => {
    const l = store.data.llm || {};
    ok(res, { baseUrl: l.baseUrl || "", apiKey: l.apiKey || "", model: l.model || "", configured: llmConfigured(l) });
  });

  app.put("/api/settings/llm", requirePerm("*"), (req, res) => {
    const parsed = z
      .object({
        baseUrl: z.string().trim().max(300).optional(),
        apiKey: z.string().trim().max(500).optional(),
        model: z.string().trim().max(80).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const cur = store.data.llm || {};
    const next = {
      baseUrl: (parsed.data.baseUrl !== undefined ? parsed.data.baseUrl : cur.baseUrl) || "",
      apiKey: (parsed.data.apiKey !== undefined ? parsed.data.apiKey : cur.apiKey) || "",
      model: (parsed.data.model !== undefined ? parsed.data.model : cur.model) || "",
    };
    store.data.llm = next;
    store.audit(req.actor, "llm.config", "", `model=${next.model || "-"} baseUrl=${next.baseUrl ? "set" : "-"} apiKey=${next.apiKey ? "set" : "-"}`);
    store.save();
    ok(res, { baseUrl: next.baseUrl, apiKey: next.apiKey, model: next.model, configured: llmConfigured(next) });
  });

  // ---------------- auth（登录 / 注册 / 会话） ----------------
  function nextUserId(users) {
    let n = users.length + 1;
    while (users.some((u) => u.id === `u${n}`)) n++;
    return `u${n}`;
  }

  function makeSession(user) {
    const token = newToken();
    store.data.sessions = store.data.sessions || {};
    store.data.sessions[token] = { userId: user.id, at: new Date().toISOString() };
    const keys = Object.keys(store.data.sessions);
    if (keys.length > 200) delete store.data.sessions[keys[0]];
    store.save();
    return token;
  }

  app.post("/api/auth/register", (req, res) => {
    const parsed = z
      .object({
        username: z.string().trim().min(2, "用户名至少 2 位").max(30).regex(/^[a-zA-Z0-9_-]+$/, "用户名只能是字母/数字/_/-"),
        password: z.string().min(6, "密码至少 6 位").max(64),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const low = parsed.data.username.toLowerCase();
    if (d.users.some((u) => u.username.toLowerCase() === low)) return fail(res, 409, "CONFLICT", "用户名已存在");
    const { salt, hash } = hashPassword(parsed.data.password);
    const user = {
      id: nextUserId(d.users),
      username: parsed.data.username,
      role: "employee",
      salt,
      hash,
      personId: null,
      createdAt: new Date().toISOString(),
    };
    d.users.push(user);
    const token = makeSession(user);
    store.audit("系统", "auth.register", user.id, user.username);
    ok(res, { token, user: publicUser(user) });
  });

  app.post("/api/auth/login", (req, res) => {
    const parsed = z.object({ username: z.string().trim().min(1), password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const low = parsed.data.username.toLowerCase();
    const user = store.data.users.find((u) => u.username.toLowerCase() === low);
    if (!user || !verifyPassword(parsed.data.password, user.salt, user.hash)) {
      return fail(res, 401, "UNAUTHORIZED", "用户名或密码错误");
    }
    if (user.archived) return fail(res, 403, "FORBIDDEN", "账号已归档，请联系管理员");
    const token = makeSession(user);
    store.audit("系统", "auth.login", user.id, user.username);
    ok(res, { token, user: publicUser(user) });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (token && store.data.sessions) {
      delete store.data.sessions[token];
      store.save();
    }
    ok(res, { ok: true });
  });

  app.get("/api/auth/me", (req, res) => ok(res, { user: publicUser(req.account), role: req.user }));

  // ---------------- 账号管理（管理员）：列表 / 归档 / 恢复 -------------
  // 归档 = 停用但保留数据（成员档案/技能/证据/经验都留着），可随时恢复；不是硬删除
  app.get("/api/users", requirePerm("*"), (req, res) => {
    const d = store.data;
    const includeArchived = req.query.all === "1";
    const list = (d.users || []).filter((u) => includeArchived || !u.archived).map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      personId: u.personId || null,
      personName: ((d.people || []).find((p) => p.id === u.personId) || {}).name || "",
      archived: !!u.archived,
      archivedAt: u.archivedAt || "",
      archivedBy: u.archivedBy || "",
      createdAt: u.createdAt || "",
      self: u.id === req.account.id,
    }));
    ok(res, list);
  });

  // 改角色 / 绑定成员档案（管理员）：manager 绑定到有组织的成员后，只能看自己组织（含下级）的成员
  app.put("/api/users/:id", requirePerm("*"), (req, res) => {
    const parsed = z
      .object({
        role: z.string().trim().min(1).optional(),
        personId: z.string().trim().max(20).nullable().optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const user = (d.users || []).find((u) => u.id === req.params.id);
    if (!user) return fail(res, 404, "NOT_FOUND", "账号不存在");
    const nextRole = parsed.data.role;
    if (nextRole !== undefined) {
      if (!ROLE_DEFS.some((r) => r.id === nextRole)) return fail(res, 400, "VALIDATION", "未知角色");
      if (nextRole !== user.role) {
        if (user.id === req.account.id) return fail(res, 400, "VALIDATION", "不能修改当前登录账号的角色");
        const otherAdmins = (d.users || []).filter((u) => u.role === "admin" && !u.archived && u.id !== user.id).length;
        if (user.role === "admin" && otherAdmins < 1) return fail(res, 400, "VALIDATION", "至少保留一个管理员账号");
      }
    }
    const nextPersonId = parsed.data.personId;
    if (nextPersonId) {
      if (!(d.people || []).some((p) => p.id === nextPersonId)) return fail(res, 400, "VALIDATION", "成员档案不存在");
      const dup = (d.users || []).find((u) => u.id !== user.id && u.personId === nextPersonId);
      if (dup) return fail(res, 409, "CONFLICT", `该成员档案已绑定账号 ${dup.username}`);
    }
    if (nextRole !== undefined) user.role = nextRole;
    if (nextPersonId !== undefined) user.personId = nextPersonId || null;
    store.audit(req.actor, "user.update", user.username, `role=${user.role}${user.personId ? " · 档案 " + user.personId : ""}`);
    store.save();
    ok(res, { id: user.id, username: user.username, role: user.role, personId: user.personId || null });
  });

  app.post("/api/users/:id/archive", requirePerm("*"), (req, res) => {
    const d = store.data;
    const user = (d.users || []).find((u) => u.id === req.params.id);
    if (!user) return fail(res, 404, "NOT_FOUND", "账号不存在");
    if (user.id === req.account.id) return fail(res, 400, "VALIDATION", "不能归档当前登录的账号");
    if (user.role === "admin" && (d.users || []).filter((u) => u.role === "admin" && !u.archived).length <= 1) {
      return fail(res, 400, "VALIDATION", "至少保留一个未归档的管理员账号");
    }
    user.archived = true;
    user.archivedAt = new Date().toISOString();
    user.archivedBy = req.actor;
    for (const [tok, sess] of Object.entries(d.sessions || {})) {
      if (sess.userId === user.id) delete d.sessions[tok];
    }
    store.audit(req.actor, "user.archive", user.username, `role=${user.role}${user.personId ? " · 档案 " + user.personId : ""}`);
    store.save();
    ok(res, { id: user.id, username: user.username, archived: true, archivedAt: user.archivedAt });
  });

  app.post("/api/users/:id/unarchive", requirePerm("*"), (req, res) => {
    const d = store.data;
    const user = (d.users || []).find((u) => u.id === req.params.id);
    if (!user) return fail(res, 404, "NOT_FOUND", "账号不存在");
    user.archived = false;
    delete user.archivedAt;
    delete user.archivedBy;
    store.audit(req.actor, "user.unarchive", user.username, "恢复账号");
    store.save();
    ok(res, { id: user.id, username: user.username, archived: false });
  });

  app.get("/api/health", (req, res) => ok(res, { status: "ok", time: new Date().toISOString(), version: store.data.meta.version }));

  function tenantId() {
    return (store.data.meta && store.data.meta.tenant && store.data.meta.tenant.id) || "qianxin";
  }

  /** 主管（manager）的组织可见范围（成员 id 集合）：账号没绑成员或成员没组织 → null（不限制）；非 manager → null */
  function managerOrgScope(req) {
    if (req.roleId !== "manager") return null;
    return orgScopePeople(store.data, req.account.personId);
  }

  /** 插件 + 配置状态（配置值存 store.data.pluginConfig[id]，只给管理员看值；其他人只看是否已配） */
  function pluginsWithConfig(tenant, roleId) {
    const cfg = store.data.pluginConfig || {};
    const isAdmin = can(roleId, "*");
    return pluginsForTenant(tenant, store.data.pluginInstalled || []).map((p) => {
      const values = cfg[p.id] || {};
      const out = { ...p, configured: Object.fromEntries((p.config || []).map((c) => [c.key, !!values[c.key]])) };
      if (isAdmin) out.values = values;
      return out;
    });
  }

  // 已装 onet 时：岗位兴趣码 roleHints 改用 O*NET career_interest_types 推导（3 字母码）；未装回退 interest.json 原值
  function interestForBootstrap() {
    const interest = loadInterest();
    if (!(store.data.pluginInstalled || []).includes("onet")) return interest;
    const hints = {};
    for (const [rid, soc] of Object.entries(ROLE_SOC)) {
      const c = onetInterestCode(soc);
      if (c && c.code) hints[rid] = c.code.split("");
    }
    return { ...interest, roleHints: hints };
  }

  app.get("/api/bootstrap", (req, res) => {
    if (recalcAll(store.data)) store.save(); // 技能分随数据源变化实时重算（分数化等级）；有成长历史新增则落盘
    // 数据可见性分级：按角色裁剪 people（本人全量 / HR 全量 / 主管技能+负荷 / 同事技能标签）
    const data = {
      ...store.data,
      rbacRoles: ROLE_DEFS,
      interest: interestForBootstrap(),
      plugins: pluginsWithConfig(tenantId(), req.roleId),
      me: publicUser(req.account),
    };
    data.perf = perfForAccount(store.data, req.account); // 绩效闭环页：租户 perf + 本人采集的绩效系统数据
    delete data.sessions; // 不要把会话 token 发给前端
    delete data.users; // 不要暴露账号（含 salt/hash）
    delete data.pluginConfig; // 插件配置值只通过 plugins[].values 给管理员
    delete data.bossSession; // BOSS 登录态（cookie）只在服务端用
    data.llm = can(req.roleId, "*")
      ? { ...(store.data.llm || {}), configured: llmConfigured(store.data.llm) }
      : { configured: llmConfigured(store.data.llm) };
    let peopleForView = activePeople(store.data);
    // 主管（manager）：如果账号关联了成员且该成员有组织 → 只能看本组织（含下级）的人
    const scope = managerOrgScope(req);
    if (scope) peopleForView = peopleForView.filter((p) => scope.has(p.id) || p.id === req.account.personId);
    data.people = peopleForRole(peopleForView, req.roleId, req.account.personId);
    // 已归档账号：相关审计记录也不再显示（数据保留在库里，恢复账号后回来）
    const archivedUsers = (store.data.users || []).filter((u) => u.archived);
    if (archivedUsers.length) {
      const skipTargets = new Set(archivedUsers.flatMap((u) => [u.personId, u.username].filter(Boolean)));
      const skipActors = new Set(archivedUsers.map((u) => u.username));
      data.audits = (store.data.audits || []).filter((a) => !skipTargets.has(a.target) && !skipActors.has(a.actor));
    }
    ok(res, data);
  });

  // ---------------- plugins（插件注册表 + 租户安装列表 + 页面配置；标准见 plugins/README.md） ----------------
  app.get("/api/plugins", (req, res) => {
    const task = tenantId();
    ok(res, { tenant: task, installed: store.data.pluginInstalled || [], plugins: pluginsWithConfig(task, req.roleId) });
  });

  app.put("/api/plugins", requirePerm("*"), (req, res) => {
    const parsed = z.object({ installed: z.array(z.string()).max(100) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    try {
      const installed = normalizeInstalled(parsed.data.installed);
      store.data.pluginInstalled = installed;
      store.audit(req.actor, "plugins.update", tenantId(), installed.join(", "));
      store.save();
      ok(res, { tenant: tenantId(), installed, plugins: pluginsWithConfig(tenantId(), req.roleId) });
    } catch (e) {
      return fail(res, 400, "VALIDATION", e.message);
    }
  });

  /** 插件的 data 文件（如 grade 的任职资格标准）→ 写入 store.data（安装时加载） */
  function applyPluginData(plugin) {
    if (!plugin || !plugin.data) return "";
    const file = path.join(REPO_ROOT, "plugins", plugin.dir || plugin.id, plugin.data);
    if (!fs.existsSync(file)) throw new Error(`插件数据文件不存在：${plugin.data}`);
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    if (plugin.id === "grade") {
      store.data.meta = store.data.meta || {};
      store.data.meta.gradeBands = j.gradeBands || [];
      store.data.meta.gradeNote = j.gradeNote || "";
      store.data.meta.gradeStandards = j.gradeStandards || {};
      return "已加载任职资格标准";
    }
    return "";
  }

  // 安装插件：执行插件的 install 动作（如 onet 下载离线库到默认目录 server/data/onet），成功后加入已安装
  app.post("/api/plugins/:id/install", requirePerm("*"), async (req, res) => {
    const tenant = tenantId();
    const plugin = pluginsForTenant(tenant, store.data.pluginInstalled || []).find((p) => p.id === req.params.id);
    if (!plugin) return fail(res, 404, "NOT_FOUND", `未知插件：${req.params.id}`);
    if (plugin.tenants && !plugin.tenants.includes("*") && !plugin.tenants.includes(tenant)) {
      return fail(res, 400, "INCOMPATIBLE", `插件 ${plugin.id} 不适用于当前租户`);
    }
    let log = "";
    if (plugin.install && plugin.install.command) {
      try {
        log = await runInstallCommand(plugin.install.command, plugin.install.timeout || 180000);
      } catch (e) {
        return fail(res, 500, "INSTALL_FAILED", `安装失败：${e.message}`);
      }
    }
    let loaded = "";
    if (plugin.data) {
      try {
        loaded = applyPluginData(plugin) || "";
      } catch (e) {
        return fail(res, 500, "INSTALL_FAILED", `插件数据加载失败：${e.message}`);
      }
    }
    const installed = [...new Set([...(store.data.pluginInstalled || []), plugin.id])];
    store.data.pluginInstalled = installed;
    store.audit(req.actor, "plugin.install", plugin.id, plugin.install ? plugin.install.target || "install" : loaded || "启用");
    store.save();
    ok(res, { id: plugin.id, installed, log: String(log).slice(-2000), loaded });
  });

  // 页面配置插件参数（存运行时数据 store.data.pluginConfig[id]；不写仓库文件）
  app.put("/api/plugins/:id/config", requirePerm("*"), (req, res) => {
    const parsed = z.object({ values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const plugin = pluginsForTenant(tenantId(), store.data.pluginInstalled || []).find((p) => p.id === req.params.id);
    if (!plugin) return fail(res, 404, "NOT_FOUND", `未知插件：${req.params.id}`);
    const allowed = new Set((plugin.config || []).map((c) => c.key));
    const unknown = Object.keys(parsed.data.values).filter((k) => !allowed.has(k));
    if (unknown.length) return fail(res, 400, "VALIDATION", `未知配置项：${unknown.join(", ")}`);
    const clean = {};
    for (const [k, v] of Object.entries(parsed.data.values)) {
      if (v === null || v === undefined) continue;
      const s = String(v).trim();
      if (s) clean[k] = s.slice(0, 2000);
    }
    const d = store.data;
    d.pluginConfig = d.pluginConfig || {};
    d.pluginConfig[plugin.id] = clean;
    store.audit(req.actor, "plugin.config", plugin.id, Object.keys(clean).join(", ") || "（清空）");
    store.save();
    ok(res, { id: plugin.id, values: clean });
  });

  app.get("/api/audits", requirePerm("audit:read"), (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    ok(res, store.data.audits.slice(0, limit));
  });

  // ---------------- skills ----------------
  app.post("/api/skills", requirePerm("skill:write"), (req, res) => {
    const parsed = skillCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const v = parsed.data;
    const nameErr = skillNameError(v.name);
    if (nameErr) return fail(res, 400, "VALIDATION", nameErr);
    if (!d.categories.includes(v.cat)) return fail(res, 400, "VALIDATION", `未知类别：${v.cat}`);
    if (d.skills.some((s) => s.name === v.name)) return fail(res, 409, "CONFLICT", `技能已存在：${v.name}`);
    {
      // 创建前用 sgrep 搜一次相似技能（语义 + 关键词混合）：命中就提示去已有技能上加别名 / 合并
      const sim = findSimilarSkill(d, v.name);
      if (sim) return fail(res, 409, "CONFLICT", `与已有技能「${sim.skill.name}」(${sim.skill.id}) 相似（${sim.how}），请直接用已有技能或在其别名里加「${v.name}」`);
    }
    const item = { id: nextSkillId(d.skills), name: v.name, cat: v.cat, def: v.def, src: v.src && v.src.length ? v.src : ["人工"], ...(v.type ? { type: v.type } : {}) };
    d.skills.push(item);
    store.audit(req.actor, "skill.create", item.id, item.name);
    store.save();
    ok(res, item);
  });

  app.put("/api/skills/:id", requirePerm("skill:write"), (req, res) => {
    const parsed = skillUpdateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const s = d.skills.find((x) => x.id === req.params.id);
    if (!s) return fail(res, 404, "NOT_FOUND", "技能不存在");
    const v = parsed.data;
    if (v.name) {
      const nameErr = skillNameError(v.name);
      if (nameErr) return fail(res, 400, "VALIDATION", nameErr);
    }
    if (v.cat && !d.categories.includes(v.cat)) return fail(res, 400, "VALIDATION", `未知类别：${v.cat}`);
    if (v.name && d.skills.some((x) => x.id !== s.id && x.name === v.name)) return fail(res, 409, "CONFLICT", `技能名重复：${v.name}`);
    Object.assign(s, v);
    store.audit(req.actor, "skill.update", s.id, JSON.stringify(v));
    store.save();
    ok(res, s);
  });

  app.delete("/api/skills/:id", requirePerm("skill:write"), (req, res) => {
    const d = store.data;
    const idx = d.skills.findIndex((x) => x.id === req.params.id);
    if (idx < 0) return fail(res, 404, "NOT_FOUND", "技能不存在");
    const id = req.params.id;
    const refs = [];
    if (Object.values(d.roleReqs).some((list) => list.some(([sid]) => sid === id))) refs.push("岗位技能矩阵");
    if (d.projects.some((p) => p.need.some((n) => n.skill === id))) refs.push("项目技能需求");
    if (d.people.some((p) => p.skills && p.skills[id])) refs.push("人员技能档案");
    if (refs.length) return fail(res, 409, "IN_USE", `技能仍被引用：${refs.join("、")}`);
    const [removed] = d.skills.splice(idx, 1);
    store.audit(req.actor, "skill.delete", id, removed.name);
    store.save();
    ok(res, { id });
  });

  // ---------------- 技能标准：去重 / AI 补全 / COE 确认（docs/prd-gamification.md §3） ----------------
  app.post("/api/skills/dedupe", requirePerm("skill:write"), (req, res) => {
    const d = store.data;
    const merged = dedupeSkills(d);
    store.audit(req.actor, "skill.dedupe", "", merged.map(([a, b]) => `${a}→${b}`).join(", ") || "无重复");
    store.save();
    ok(res, { merged, total: d.skills.length });
  });

  app.post("/api/skills/standardize", requirePerm("skill:write"), async (req, res) => {
    const d = store.data;
    const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids : null;
    const todo = (d.skills || []).filter((s) => !ids || ids.includes(s.id));
    const out = await standardizeSkillsWithLlm(d, { skills: todo, llm: d.llm });
    store.audit(req.actor, "skill.standardize", "", `${out.updated} 个技能（${out.mode}${out.model ? " · " + out.model : ""}）`);
    store.save();
    ok(res, out);
  });

  // 手动合并重复技能：把 dropIds 并入 keepId（人员技能 / 岗位矩阵 / 项目需求 / 成长记录引用都迁过去）
  app.post("/api/skills/merge", requirePerm("skill:write"), (req, res) => {
    const parsed = z.object({ keepId: z.string().min(1), dropIds: z.array(z.string().min(1)).min(1) }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const keep = d.skills.find((s) => s.id === parsed.data.keepId);
    if (!keep) return fail(res, 404, "NOT_FOUND", "保留的技能不存在");
    const dropped = mergeSkills(d, parsed.data.keepId, parsed.data.dropIds);
    store.audit(req.actor, "skill.merge", keep.id, `并入 ${dropped.join(", ") || "无"}`);
    store.save();
    ok(res, { keep: keep.id, dropped, total: d.skills.length });
  });

  app.post("/api/skills/:id/verify", requirePerm("skill:write"), (req, res) => {
    const d = store.data;
    const s = d.skills.find((x) => x.id === req.params.id);
    if (!s) return fail(res, 404, "NOT_FOUND", "技能不存在");
    s.verified = true;
    s.verifiedAt = new Date().toISOString().slice(0, 10);
    store.audit(req.actor, "skill.verify", s.id, s.name);
    store.save();
    ok(res, s);
  });

  // ---------------- skill candidates (词典外候选) ----------------
  app.post("/api/skill-candidates", requirePerm("project:write"), (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1, "技能名必填").max(40),
        cat: z.string().trim().max(30).optional(),
        reason: z.string().trim().max(300).optional(),
        source: z.string().trim().max(80).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const name = parsed.data.name;
    const nameErr = skillNameError(name);
    if (nameErr) return fail(res, 400, "VALIDATION", nameErr);
    if (d.skills.some((s) => s.name === name)) return fail(res, 409, "CONFLICT", `技能已在词典中：${name}`);
    if (d.skillCandidates.some((c) => c.name === name)) return fail(res, 409, "CONFLICT", "该候选已存在");
    const item = {
      id: `SC${Date.now().toString(36)}`,
      name,
      cat: parsed.data.cat || "通用能力",
      reason: parsed.data.reason || "",
      source: parsed.data.source || "项目 AI 拆解",
      status: "pending",
      createdAt: new Date().toISOString().slice(0, 10),
    };
    d.skillCandidates.push(item);
    store.audit(req.actor, "skillCandidate.create", item.id, name);
    store.save();
    ok(res, item);
  });

  app.post("/api/skill-candidates/:id/approve", requirePerm("skill:write"), (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(60).optional(),
        cat: z.string().trim().min(1).max(30).optional(),
        def: z.string().trim().min(1, "技能定义必填").max(300),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const idx = d.skillCandidates.findIndex((c) => c.id === req.params.id);
    if (idx < 0) return fail(res, 404, "NOT_FOUND", "候选不存在");
    const c = d.skillCandidates[idx];
    const name = parsed.data.name || c.name;
    const nameErr = skillNameError(name);
    if (nameErr) return fail(res, 400, "VALIDATION", nameErr);
    if (d.skills.some((s) => s.name === name)) return fail(res, 409, "CONFLICT", `技能已存在：${name}`);
    const cat = parsed.data.cat || c.cat || d.categories[0];
    if (!d.categories.includes(cat)) return fail(res, 400, "VALIDATION", `未知类别：${cat}`);
    const item = { id: nextSkillId(d.skills), name, cat, def: parsed.data.def, src: ["人工"] };
    d.skills.push(item);
    d.skillCandidates.splice(idx, 1);
    store.audit(req.actor, "skillCandidate.approve", item.id, `${c.name} → ${item.name}`);
    store.save();
    ok(res, item);
  });

  app.post("/api/skill-candidates/:id/reject", requirePerm("skill:write"), (req, res) => {
    const d = store.data;
    const idx = d.skillCandidates.findIndex((c) => c.id === req.params.id);
    if (idx < 0) return fail(res, 404, "NOT_FOUND", "候选不存在");
    const [removed] = d.skillCandidates.splice(idx, 1);
    store.audit(req.actor, "skillCandidate.reject", removed.id, removed.name);
    store.save();
    ok(res, { id: removed.id });
  });

  // ---------------- projects ----------------
  app.post("/api/projects", requirePerm("project:write"), (req, res) => {
    const parsed = projectCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    if (d.projects.some((p) => p.name === parsed.data.name)) return fail(res, 409, "CONFLICT", "项目名已存在");
    const item = {
      id: nextProjectId(d.projects),
      name: parsed.data.name,
      status: parsed.data.status || "进行中",
      description: parsed.data.description || "",
      need: [],
      team: [],
      createdAt: new Date().toISOString().slice(0, 10),
    };
    d.projects.push(item);
    store.audit(req.actor, "project.create", item.id, item.name);
    store.save();
    ok(res, item);
  });

  app.put("/api/projects/:id", requirePerm("project:write"), (req, res) => {
    const parsed = projectUpdateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    if (parsed.data.name && d.projects.some((x) => x.id !== p.id && x.name === parsed.data.name)) {
      return fail(res, 409, "CONFLICT", "项目名已存在");
    }
    Object.assign(p, parsed.data);
    store.audit(req.actor, "project.update", p.id, p.name);
    store.save();
    ok(res, p);
  });

  app.delete("/api/projects/:id", requirePerm("project:write"), (req, res) => {
    const d = store.data;
    const idx = d.projects.findIndex((x) => x.id === req.params.id);
    if (idx < 0) return fail(res, 404, "NOT_FOUND", "项目不存在");
    const [removed] = d.projects.splice(idx, 1);
    store.audit(req.actor, "project.delete", removed.id, removed.name);
    store.save();
    ok(res, { id: removed.id });
  });

  app.put("/api/projects/:id/needs", requirePerm("project:write"), (req, res) => {
    const parsed = needsSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    const seen = new Set();
    for (const n of parsed.data.need) {
      if (!d.skills.some((s) => s.id === n.skill)) return fail(res, 400, "VALIDATION", `技能不存在：${n.skill}`);
      if (seen.has(n.skill)) return fail(res, 400, "VALIDATION", `同一技能只能出现一次：${n.skill}`);
      seen.add(n.skill);
    }
    p.need = parsed.data.need;
    store.audit(req.actor, "project.needs.update", p.id, `${p.need.length} 条`);
    store.save();
    ok(res, p);
  });

  app.put("/api/projects/:id/team", requirePerm("project:write"), (req, res) => {
    const parsed = z.object({ team: z.array(z.string()).max(100) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    if (parsed.data.team.some((id) => !d.people.some((x) => x.id === id))) return fail(res, 400, "VALIDATION", "成员不存在");
    p.team = [...new Set(parsed.data.team)];
    store.audit(req.actor, "project.team.update", p.id, `${p.team.length} 人`);
    store.save();
    ok(res, p);
  });

  // Boss 战：血量 / 队伍战力 / 缺口
  app.get("/api/projects/:id/boss", (req, res) => {
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    ok(res, bossStats(d, p));
  });

  // 项目结项 = 击杀 Boss → 成员获得技能经验
  app.post("/api/projects/:id/boss/finish", requirePerm("project:write"), (req, res) => {
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    const out = killBoss(d, p, req.actor);
    store.audit(req.actor, "boss.kill", p.id, `战力比 ${out.stats.ratio}，发放 ${out.rewards.length} 人`);
    store.save();
    ok(res, out);
  });

  // HRBP 战略视角：团队战力 / 效率 / 缺口 / 单点风险
  app.get("/api/team/strategy", (req, res) => {
    if (!["hrbp", "coe", "admin"].includes(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    ok(res, teamStrategy(store.data));
  });

  // ---------------- HRBP 战略规划（岗位技能缺口 → 目标 → 行动：招聘/培训/项目/导师） ----------------
  const canPlan = (roleId) => ["hrbp", "coe", "admin"].includes(roleId);
  const planItemSchema = z.object({
    skill: z.string().trim().min(1),
    targetLevel: z.number().int().min(1).max(5),
    targetCount: z.number().int().min(1).max(999),
    action: z.string().trim().max(20).optional(),
    note: z.string().trim().max(200).optional(),
    state: z.string().trim().max(10).optional(),
  });
  const planSchema = z.object({
    title: z.string().trim().min(1, "规划标题必填").max(80),
    orgId: z.string().trim().max(20).nullable().optional(),
    period: z.string().trim().max(20).optional(),
    items: z.array(planItemSchema).max(50).optional(),
    status: z.string().trim().max(20).optional(),
  });

  app.get("/api/strategy/plans", (req, res) => {
    if (!canPlan(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    ok(res, (store.data.strategyPlans || []).map((p) => planWithProgress(store.data, p)));
  });

  // 自动建议规划项：按岗位技能矩阵 × 组织成员现状，列出有缺口的技能
  app.get("/api/strategy/suggest", (req, res) => {
    if (!canPlan(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    ok(res, suggestPlanItems(store.data, req.query.org || null));
  });

  app.post("/api/strategy/plans", (req, res) => {
    if (!canPlan(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    const parsed = planSchema.safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    d.strategyPlans = d.strategyPlans || [];
    let n = d.strategyPlans.length + 1;
    while (d.strategyPlans.some((p) => p.id === `PLAN${n}`)) n++;
    const plan = {
      id: `PLAN${n}`,
      title: parsed.data.title,
      orgId: parsed.data.orgId || null,
      period: parsed.data.period || "",
      status: parsed.data.status || "进行中",
      items: (parsed.data.items || []).map((it) => ({ ...it, action: it.action || "培训", note: it.note || "" })),
      createdAt: new Date().toISOString().slice(0, 10),
      createdBy: req.actor,
    };
    d.strategyPlans.push(plan);
    store.audit(req.actor, "strategy.plan.create", plan.id, `${plan.title} · ${plan.items.length} 项`);
    store.save();
    ok(res, planWithProgress(d, plan));
  });

  app.put("/api/strategy/plans/:id", (req, res) => {
    if (!canPlan(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    const parsed = planSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const plan = (d.strategyPlans || []).find((p) => p.id === req.params.id);
    if (!plan) return fail(res, 404, "NOT_FOUND", "规划不存在");
    Object.assign(plan, parsed.data);
    if (parsed.data.items) plan.items = parsed.data.items.map((it) => ({ ...it, action: it.action || "培训", note: it.note || "" }));
    store.audit(req.actor, "strategy.plan.update", plan.id, plan.title);
    store.save();
    ok(res, planWithProgress(d, plan));
  });

  app.delete("/api/strategy/plans/:id", (req, res) => {
    if (!canPlan(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要 HRBP / COE / 管理员权限");
    const d = store.data;
    const idx = (d.strategyPlans || []).findIndex((p) => p.id === req.params.id);
    if (idx < 0) return fail(res, 404, "NOT_FOUND", "规划不存在");
    const [removed] = d.strategyPlans.splice(idx, 1);
    store.audit(req.actor, "strategy.plan.delete", removed.id, removed.title);
    store.save();
    ok(res, { id: removed.id });
  });

  // 关系图（内置降级）：人—技能—项目—团队
  app.get("/api/graph/relations", (req, res) => {
    ok(res, buildRelations(store.data));
  });

  // 可选插件 neo4j：把关系图同步到 Neo4j（HTTP Transaction API）
  app.post("/api/neo4j/sync", requirePerm("*"), async (req, res) => {
    if (!(store.data.pluginInstalled || []).includes("neo4j")) {
      return fail(res, 400, "VALIDATION", "未安装 neo4j 插件（系统 → 插件）");
    }
    const cfg = (store.data.pluginConfig || {}).neo4j || {};
    try {
      const out = await syncNeo4j(store.data, cfg);
      store.data.neo4jSync = { at: new Date().toISOString(), ok: true, nodes: out.nodes, links: out.links };
      store.audit(req.actor, "neo4j.sync", "", `${out.nodes} 节点 / ${out.links} 关系`);
      store.save();
      ok(res, out);
    } catch (e) {
      fail(res, 500, "NEO4J", e.message);
    }
  });

  // Neo4j 自动同步：装了 neo4j 插件且配了地址 → 数据一变（任何 store.save，防抖 1.2s）就自动写入，不用手动点按钮
  {
    let timer = null;
    let syncing = false;
    let dirty = false;
    const neo4jCfg = () => {
      const d = store.data;
      const c = (d.pluginConfig || {}).neo4j || {};
      if (!(d.pluginInstalled || []).includes("neo4j") || !String(c.uri || "").trim()) return null;
      return c;
    };
    function schedule() {
      if (!neo4jCfg()) return;
      dirty = true;
      if (timer) return;
      timer = setTimeout(runSync, 1200);
      timer.unref?.();
    }
    async function runSync() {
      timer = null;
      if (syncing || !dirty) return;
      const cfg = neo4jCfg();
      if (!cfg) return;
      dirty = false;
      syncing = true;
      try {
        const out = await syncNeo4j(store.data, cfg);
        store.data.neo4jSync = { at: new Date().toISOString(), ok: true, nodes: out.nodes, links: out.links };
        store.audit("系统", "neo4j.sync", "", `自动同步 ${out.nodes} 节点 / ${out.links} 关系`);
      } catch (e) {
        const msg = String((e && e.message) || e).slice(0, 200);
        const prev = store.data.neo4jSync;
        store.data.neo4jSync = { at: new Date().toISOString(), ok: false, error: msg };
        if (!prev || prev.ok !== false || prev.error !== msg) store.audit("系统", "neo4j.sync", "", `自动同步失败：${msg}`);
      } finally {
        syncing = false;
        if (dirty) schedule();
      }
    }
    const origSave = store.save.bind(store);
    store.save = () => {
      origSave();
      schedule();
    };
    schedule(); // 启动时已配置的话也同步一次
  }

  app.post("/api/projects/:id/ai-suggest", requirePerm("project:write"), async (req, res) => {
    const d = store.data;
    const p = d.projects.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    const result = await suggestProjectSkills({ project: p, skills: d.skills, llm: d.llm });
    store.audit(req.actor, "ai.suggest", p.id, `${result.mode} · ${result.suggestions.length} 条`);
    ok(res, result);
  });

  // ---------------- people（初始化用户 / 编辑档案） ----------------
  const personCreateSchema = z.object({
    name: z.string().trim().min(1, "姓名必填").max(40),
    role: z.string().min(1, "岗位必填"),
    title: z.string().trim().max(40).optional(),
    email: z.string().trim().max(80).optional(),
    unit: z.string().trim().max(60).optional(),
    orgId: z.string().trim().max(20).optional(),
    gradeP: z.string().trim().max(10).optional(),
    gradeT: z.string().trim().max(10).optional(),
    load: z.number().int().min(0).max(100).optional(),
    repo: z.string().trim().max(200).optional(),
    jixiaoAuth: z.string().trim().max(500).optional(),
    resume: z
      .object({ filename: z.string().trim().min(1).max(120), base64: z.string().min(1).max(8_000_000) })
      .optional(),
  });

  function nextPersonId(people) {
    let n = people.length + 1;
    while (people.some((p) => p.id === `p${n}`)) n++;
    return `p${n}`;
  }

  /** 技能名 → 词典技能（精确/去空格匹配；短名如 AI/Go 看前缀，长名看包含） */
  function findDictSkill(d, name) {
    const norm = (x) => String(x || "").trim().toLowerCase().replace(/\s+/g, "");
    const low = norm(name);
    if (!low) return null;
    const namesOf = (s) => [s.name, ...(s.aliases || [])].map(norm).filter(Boolean);
    const exact = d.skills.find((s) => namesOf(s).includes(low));
    if (exact) return exact;
    const contains = d.skills.find((s) =>
      namesOf(s).some((n) => {
        if (low.length >= 3) return n.includes(low) || low.includes(n);
        return n.startsWith(low) || low.startsWith(n);
      })
    );
    if (contains) return contains;
    // 没命中就 sgrep 语义 + 关键词混合搜一次
    const sim = findSimilarSkill(d, name);
    if (sim) {
      rememberAlias(sim.skill, name);
      return sim.skill;
    }
    return null;
  }

  /** 把简历分析结果（AI / 规则）写入成员技能：词典有就复用，词典没有就自动建技能；等级取 max（不降已有等级） */
  function applyResumeAnalysis(d, person, analysis, { file, chars, actor }) {
    const today = new Date().toISOString().slice(0, 10);
    const used = [];
    const created = [];
    person.skills = person.skills || {};
    for (const sk of analysis.skills || []) {
      const name = String((sk && sk.name) || "").trim();
      if (!name) continue;
      let dictSkill = findDictSkill(d, name);
      if (!dictSkill) {
        if (created.length >= 15) continue;
        let n = d.skills.length + 1;
        while (d.skills.some((s) => s.id === `SK${String(n).padStart(2, "0")}`)) n++;
        const id = `SK${String(n).padStart(2, "0")}`;
        const cat = categoryOfKeyword(name);
        ensureCategory(d, cat);
        dictSkill = { id, name, cat, def: `${name}（从简历提取，待 COE 补充定义与 L1–L5）`, src: ["简历"], verified: false };
        d.skills.push(dictSkill);
        created.push(id);
      }
      const sid = dictSkill.id;
      if (used.includes(sid)) continue;
      used.push(sid);
      const level = Math.max(1, Math.min(5, Math.round(Number(sk.level) || 2)));
      const text = String(sk.evidence || `简历技能：${dictSkill.name}`).slice(0, 160);
      const prev = person.skills[sid];
      if (prev) {
        prev.level = Math.max(Number(prev.level) || 0, level);
        prev.resumeLevel = Math.max(Number(prev.resumeLevel) || 0, level);
        prev.ev = prev.ev || [];
        if (!prev.ev.some((e) => e.t === "简历" && e.text === text)) prev.ev.push({ t: "简历", d: today, text });
      } else {
        person.skills[sid] = { level, resumeLevel: level, status: "pending", ev: [{ t: "简历", d: today, text }] };
      }
    }
    recalcPerson(person, { source: "resume" });
    person.resume = {
      file,
      chars,
      skills: used,
      keywords: used.map((sid) => (d.skills.find((s) => s.id === sid) || {}).name).filter(Boolean).slice(0, 12),
      summary: analysis.summary || "",
      highlights: analysis.highlights || null,
      mode: analysis.mode || "rule",
      ...(analysis.model ? { model: analysis.model } : {}),
      at: today,
    };
    store.audit(actor, "resume.import", person.id, `${file} → ${used.length} 项技能（含新建 ${created.length}，${analysis.mode || "rule"}）`);
    return { skills: used, created, mode: analysis.mode || "rule", model: analysis.model || "" };
  }

  async function createPersonRecord(v, actor) {
    const d = store.data;
    // 岗位词典为空（空环境）时，问卷里填的岗位先自由记录；有岗位词典后必须属于词典
    if (d.roles.length && !d.roles.some((r) => r.id === v.role)) return { code: 400, kind: "VALIDATION", msg: `未知岗位：${v.role}` };
    if (d.people.some((p) => p.name === v.name)) return { code: 409, kind: "CONFLICT", msg: `已有同名成员：${v.name}` };

    let resumeText = null;
    if (v.resume) {
      try {
        resumeText = extractResumeText(v.resume.filename, v.resume.base64);
      } catch (e) {
        return { code: 400, kind: "RESUME", msg: `简历解析失败：${e.message}` };
      }
    }
    const item = {
      id: nextPersonId(d.people),
      name: v.name,
      role: v.role,
      title: v.title || (d.roles.find((r) => r.id === v.role) || {}).name || v.role,
      load: v.load ?? 60,
      gradeP: v.gradeP || "",
      gradeT: v.gradeT || "",
      unit: v.unit || "",
      orgId: v.orgId || "",
      email: v.email || "",
      repo: v.repo || "",
      jixiaoAuth: v.jixiaoAuth || "",
      skills: {},
      projects: [],
    };
    if (item.orgId) {
      const org = (d.orgs || []).find((o) => o.id === item.orgId);
      if (org) item.unit = org.name;
    }
    if (resumeText !== null) {
      const analysis = await analyzeResumeWithLlm(resumeText, { skills: d.skills, gradeT: item.gradeT, llm: d.llm });
      applyResumeAnalysis(d, item, analysis, { file: v.resume.filename, chars: resumeText.length, actor });
    }
    d.people.push(item);
    return { item };
  }

  app.post("/api/people", requirePerm("people:write"), async (req, res) => {
    const parsed = personCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const out = await createPersonRecord(parsed.data, req.actor);
    if (out.msg) return fail(res, out.code, out.kind, out.msg);
    store.audit(req.actor, "people.create", out.item.id, out.item.name);
    store.save();
    ok(res, out.item);
  });

  // 首次登录问卷：普通用户创建「自己的」档案并关联账号
  app.post("/api/onboarding", async (req, res) => {
    if (req.account.personId) return fail(res, 409, "CONFLICT", "已完成初始化，无需重复填写");
    const parsed = personCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const out = await createPersonRecord(parsed.data, req.actor);
    if (out.msg) return fail(res, out.code, out.kind, out.msg);
    req.account.personId = out.item.id;
    store.audit(req.actor, "onboarding", out.item.id, out.item.name);
    store.save();
    ok(res, out.item);
  });

  // 重新上传简历 → AI 分析技能与等级（本人或 COE/管理员）
  app.post("/api/people/:id/resume", async (req, res) => {
    const d = store.data;
    const p = d.people.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const self = !!req.account.personId && req.account.personId === p.id;
    if (!self && !can(req.roleId, "people:write")) return fail(res, 403, "FORBIDDEN", "当前角色没有权限");
    const parsed = z
      .object({ filename: z.string().trim().min(1).max(120), base64: z.string().min(1).max(8_000_000) })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    let text;
    try {
      text = extractResumeText(parsed.data.filename, parsed.data.base64);
    } catch (e) {
      return fail(res, 400, "RESUME", `简历解析失败：${e.message}`);
    }
    const analysis = await analyzeResumeWithLlm(text, { skills: d.skills, gradeT: p.gradeT, llm: d.llm });
    const out = applyResumeAnalysis(d, p, analysis, { file: parsed.data.filename, chars: text.length, actor: req.actor });
    store.save();
    ok(res, out);
  });

  app.put("/api/people/:id", requirePerm("people:write"), (req, res) => {
    const parsed = personCreateSchema.partial().safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.people.find((x) => x.id === req.params.id);
    if (!p) return fail(res, 404, "NOT_FOUND", "成员不存在");
    if (parsed.data.role && d.roles.length && !d.roles.some((r) => r.id === parsed.data.role)) {
      return fail(res, 400, "VALIDATION", `未知岗位：${parsed.data.role}`);
    }
    if (parsed.data.orgId !== undefined) {
      const org = parsed.data.orgId ? (d.orgs || []).find((o) => o.id === parsed.data.orgId) : null;
      if (parsed.data.orgId && !org) return fail(res, 400, "VALIDATION", "未知组织节点");
      parsed.data.unit = org ? org.name : "";
    }
    Object.assign(p, parsed.data);
    store.audit(req.actor, "people.update", p.id, p.name);
    store.save();
    ok(res, p);
  });

  // ---------------- 组织架构树（orgs）：部门 / 团队层级 ----------------
  function orgSubtree(d, id) {
    const out = new Set([id]);
    const walk = (pid) => {
      for (const o of d.orgs || []) {
        if (o.parentId === pid && !out.has(o.id)) {
          out.add(o.id);
          walk(o.id);
        }
      }
    };
    walk(id);
    return out;
  }

  const requireOrgWrite = (req, res, next) => {
    if (["admin", "coe", "hrbp"].includes(req.roleId)) return next();
    return fail(res, 403, "FORBIDDEN", "需要 COE / HRBP / 管理员权限");
  };

  const orgSchema = z.object({
    name: z.string().trim().min(1, "组织名称必填").max(40),
    parentId: z.string().trim().max(20).nullable().optional(),
    leaderId: z.string().trim().max(20).nullable().optional(),
    order: z.number().int().min(0).max(9999).optional(),
  });

  app.get("/api/orgs", (req, res) => {
    const list = (store.data.orgs || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)));
    ok(res, list);
  });

  app.post("/api/orgs", requireOrgWrite, (req, res) => {
    const parsed = orgSchema.safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    d.orgs = d.orgs || [];
    const parentId = parsed.data.parentId || null;
    if (parentId && !d.orgs.some((o) => o.id === parentId)) return fail(res, 400, "VALIDATION", "上级组织不存在");
    if (d.orgs.some((o) => o.name === parsed.data.name && (o.parentId || null) === parentId)) {
      return fail(res, 409, "CONFLICT", "同级已有同名组织");
    }
    if (parsed.data.leaderId && !d.people.some((p) => p.id === parsed.data.leaderId)) return fail(res, 400, "VALIDATION", "负责人不存在");
    let n = d.orgs.length + 1;
    while (d.orgs.some((o) => o.id === `ORG${n}`)) n++;
    const node = {
      id: `ORG${n}`,
      name: parsed.data.name,
      parentId,
      leaderId: parsed.data.leaderId || null,
      order: parsed.data.order ?? d.orgs.length + 1,
    };
    d.orgs.push(node);
    store.audit(req.actor, "org.create", node.id, node.name);
    store.save();
    ok(res, node);
  });

  app.put("/api/orgs/:id", requireOrgWrite, (req, res) => {
    const parsed = orgSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const node = (d.orgs || []).find((o) => o.id === req.params.id);
    if (!node) return fail(res, 404, "NOT_FOUND", "组织不存在");
    if (parsed.data.parentId !== undefined) {
      const pid = parsed.data.parentId || null;
      if (pid) {
        if (!d.orgs.some((o) => o.id === pid)) return fail(res, 400, "VALIDATION", "上级组织不存在");
        if (orgSubtree(d, node.id).has(pid)) return fail(res, 400, "VALIDATION", "不能把组织挂到自己的下级里");
      }
      node.parentId = pid;
    }
    if (parsed.data.leaderId !== undefined) {
      if (parsed.data.leaderId && !d.people.some((p) => p.id === parsed.data.leaderId)) return fail(res, 400, "VALIDATION", "负责人不存在");
      node.leaderId = parsed.data.leaderId || null;
    }
    if (parsed.data.order !== undefined) node.order = parsed.data.order;
    if (parsed.data.name) {
      const dup = d.orgs.some((o) => o.id !== node.id && o.name === parsed.data.name && (o.parentId || null) === (node.parentId || null));
      if (dup) return fail(res, 409, "CONFLICT", "同级已有同名组织");
      node.name = parsed.data.name;
      // 成员显示用的 unit 跟着改名
      for (const p of d.people || []) if (p.orgId === node.id) p.unit = node.name;
    }
    store.audit(req.actor, "org.update", node.id, node.name);
    store.save();
    ok(res, node);
  });

  // 从工时系统同步组织树（get_project_list_v2 的 department 路径 → 拆层级建树）
  app.post("/api/orgs/sync-tengyun", requireOrgWrite, async (req, res) => {
    const d = store.data;
    const body = req.body || {};
    const pages = Math.max(1, Math.min(10, Number(body.pages) || 3));
    let url = String(body.mcpUrl || "").trim();
    if (!url) url = String((d.pluginConfig && d.pluginConfig.tengyun && d.pluginConfig.tengyun.mcpServer) || "").trim();
    if (!url) {
      const withUrl = (d.people || []).find((p) => p.creds && p.creds.tengyunMcpUrl);
      url = withUrl ? withUrl.creds.tengyunMcpUrl : "";
    }
    if (!url) {
      return fail(res, 400, "VALIDATION", "没有可用的工时 MCP 地址：先在「系统 → 插件 → 工时系统」配置，或某个成员在「采集配置」里填工时 MCP");
    }
    try {
      const depts = await fetchTengyunDepartments(url, { pages });
      const added = applyDepartmentsToOrgs(d, depts);
      store.audit(req.actor, "org.sync", "", `工时系统部门 ${depts.length} 条路径，新增 ${added} 个组织`);
      store.save();
      ok(res, { departments: depts.length, added, total: (d.orgs || []).length });
    } catch (e) {
      fail(res, 500, "TENGYUN", `同步工时系统部门失败：${e.message}`);
    }
  });

  app.delete("/api/orgs/:id", requireOrgWrite, (req, res) => {
    const d = store.data;
    const id = req.params.id;
    const node = (d.orgs || []).find((o) => o.id === id);
    if (!node) return fail(res, 404, "NOT_FOUND", "组织不存在");
    if (d.orgs.some((o) => o.parentId === id)) return fail(res, 409, "IN_USE", "还有下级组织，先移走");
    const members = (d.people || []).filter((p) => p.orgId === id);
    if (members.length) return fail(res, 409, "IN_USE", `组织下还有 ${members.length} 个成员，先调整成员所属组织`);
    d.orgs = d.orgs.filter((o) => o.id !== id);
    store.audit(req.actor, "org.delete", id, node.name);
    store.save();
    ok(res, { id });
  });

  // ---------------- people skills ----------------
  app.put("/api/people/:pid/skills/:sid", requirePerm("people:write"), (req, res) => {
    const parsed = z.object({ level: z.number().int().min(0).max(5), status: z.enum(["verified", "pending", "self"]).optional() }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const person = d.people.find((x) => x.id === req.params.pid);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    if (!d.skills.some((s) => s.id === req.params.sid)) return fail(res, 400, "VALIDATION", "技能不存在");
    person.skills = person.skills || {};
    if (parsed.data.level === 0) {
      delete person.skills[req.params.sid];
    } else {
      const prev = person.skills[req.params.sid] || { ev: [] };
      person.skills[req.params.sid] = { ...prev, level: parsed.data.level, status: parsed.data.status || prev.status || "self" };
    }
    store.audit(req.actor, "people.skill.update", person.id, `${req.params.sid} -> L${parsed.data.level}`);
    store.save();
    ok(res, person);
  });

  // 自评 / 领导评（各 0–10 分）：本人只能给自己 self，主管/HR/COE/管理员可以给成员 leader
  app.post("/api/people/:pid/skills/:sid/rate", (req, res) => {
    const parsed = z
      .object({
        self: z.number().min(0, "自评不能小于 0").max(10, "自评不能大于 10").optional(),
        leader: z.number().min(0, "领导评不能小于 0").max(10, "领导评不能大于 10").optional(),
        note: z.string().trim().max(200).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const person = d.people.find((x) => x.id === req.params.pid);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const skill = d.skills.find((s) => s.id === req.params.sid);
    if (!skill) return fail(res, 400, "VALIDATION", "技能不存在");
    const isSelf = !!req.account.personId && req.account.personId === person.id;
    const isLeader = ["manager", "hrbp", "coe", "admin"].includes(req.roleId);
    if (parsed.data.self !== undefined && !isSelf) return fail(res, 403, "FORBIDDEN", "只能给自己自评");
    if (parsed.data.leader !== undefined && !isLeader) return fail(res, 403, "FORBIDDEN", "只有主管 / HR / COE / 管理员可以给成员评分");
    const scope = managerOrgScope(req);
    if (parsed.data.leader !== undefined && scope && !scope.has(person.id)) {
      return fail(res, 403, "FORBIDDEN", "只能给自己组织下的成员评分");
    }
    person.skills = person.skills || {};
    const entry = person.skills[req.params.sid] || (person.skills[req.params.sid] = { ev: [] });
    if (parsed.data.self !== undefined) entry.self = parsed.data.self;
    if (parsed.data.leader !== undefined) entry.leader = parsed.data.leader;
    const r = recalcSkill(person, req.params.sid, {
      source: parsed.data.leader !== undefined ? "leader" : "self",
      reason: parsed.data.note || (parsed.data.leader !== undefined ? "领导评" : "自评"),
    });
    const day = new Date().toISOString().slice(0, 10);
    d.xpEvents = d.xpEvents || [];
    d.xpEvents.unshift({
      id: `X${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      personId: person.id,
      skillId: req.params.sid,
      source: parsed.data.leader !== undefined ? "leader" : "self",
      delta: parsed.data.leader !== undefined ? parsed.data.leader : parsed.data.self,
      reason: parsed.data.note || (parsed.data.leader !== undefined ? "领导评" : "自评"),
      actor: req.actor,
    });
    d.xpEvents = d.xpEvents.slice(0, 500);
    store.audit(req.actor, "skill.rate", `${person.id}/${req.params.sid}`, JSON.stringify({ self: parsed.data.self, leader: parsed.data.leader }));
    store.save();
    ok(res, { score: r.score, level: r.level, process: r.process, self: r.self, leader: r.leader });
  });

  // 成长目标（天赋树）：员工自己点「想升级到 Lx」，主管 / HR / COE / 管理员也可以给成员点
  app.post("/api/people/:pid/aspirations", (req, res) => {
    const parsed = z
      .object({
        skill: z.string().trim().min(1),
        targetLevel: z.number().int().min(0).max(5),
        note: z.string().trim().max(200).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const person = d.people.find((x) => x.id === req.params.pid);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const skill = d.skills.find((s) => s.id === parsed.data.skill);
    if (!skill) return fail(res, 400, "VALIDATION", "技能不存在");
    const isSelf = !!req.account.personId && req.account.personId === person.id;
    const isLeader = ["manager", "hrbp", "coe", "admin"].includes(req.roleId);
    if (!isSelf && !isLeader) return fail(res, 403, "FORBIDDEN", "只能给自己设定成长目标");
    const scope = managerOrgScope(req);
    if (!isSelf && scope && !scope.has(person.id)) {
      return fail(res, 403, "FORBIDDEN", "只能给自己组织下的成员设定成长目标");
    }
    person.aspirations = person.aspirations || {};
    const cur = Math.max(0, Number((person.skills && person.skills[parsed.data.skill] && person.skills[parsed.data.skill].level) || 0));
    if (parsed.data.targetLevel === 0) {
      delete person.aspirations[parsed.data.skill];
    } else {
      if (parsed.data.targetLevel <= cur) return fail(res, 400, "VALIDATION", `目标等级需高于当前等级 L${cur}`);
      person.aspirations[parsed.data.skill] = {
        targetLevel: parsed.data.targetLevel,
        by: isSelf ? "self" : "leader",
        note: parsed.data.note || "",
        at: new Date().toISOString().slice(0, 10),
      };
    }
    store.audit(
      req.actor,
      "skill.aspire",
      `${person.id}/${parsed.data.skill}`,
      JSON.stringify({ targetLevel: parsed.data.targetLevel, by: isSelf ? "self" : "leader" })
    );
    store.save();
    ok(res, { personId: person.id, skill: parsed.data.skill, aspiration: person.aspirations[parsed.data.skill] || null, aspirations: person.aspirations });
  });

  // 技能证据确认：本人确认（pending → self）；主管 / HRBP / COE / 管理员审核通过（→ verified）
  app.post("/api/people/:pid/skills/:sid/confirm", (req, res) => {
    const d = store.data;
    const person = d.people.find((x) => x.id === req.params.pid);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const entry = person.skills && person.skills[req.params.sid];
    if (!entry) return fail(res, 404, "NOT_FOUND", "该成员没有这项技能");
    const isSelf = !!req.account.personId && req.account.personId === person.id;
    const isReviewer = ["manager", "hrbp", "coe", "admin"].includes(req.roleId);
    if (!isSelf && !isReviewer) return fail(res, 403, "FORBIDDEN", "只能确认自己的技能");
    const scope = managerOrgScope(req);
    if (!isSelf && scope && !scope.has(person.id)) return fail(res, 403, "FORBIDDEN", "只能确认自己组织下的成员");
    if (isReviewer) entry.status = "verified";
    else if (entry.status !== "verified") entry.status = "self";
    const sk = (d.skills || []).find((s) => s.id === req.params.sid) || { name: req.params.sid };
    store.audit(req.actor, isReviewer ? "skill.verify" : "skill.self", `${person.id}/${req.params.sid}`, `${person.name} · ${sk.name} → ${entry.status}`);
    store.save();
    ok(res, { id: person.id, skill: req.params.sid, status: entry.status });
  });

  // 驳回：把误抽取的技能从成员档案移除（本人或审核人）
  app.post("/api/people/:pid/skills/:sid/reject", (req, res) => {
    const d = store.data;
    const person = d.people.find((x) => x.id === req.params.pid);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const entry = person.skills && person.skills[req.params.sid];
    if (!entry) return fail(res, 404, "NOT_FOUND", "该成员没有这项技能");
    const isSelf = !!req.account.personId && req.account.personId === person.id;
    const isReviewer = ["manager", "hrbp", "coe", "admin"].includes(req.roleId);
    if (!isSelf && !isReviewer) return fail(res, 403, "FORBIDDEN", "只能驳回自己的技能");
    const scope = managerOrgScope(req);
    if (!isSelf && scope && !scope.has(person.id)) return fail(res, 403, "FORBIDDEN", "只能处理自己组织下的成员");
    const sk = (d.skills || []).find((s) => s.id === req.params.sid) || { name: req.params.sid };
    delete person.skills[req.params.sid];
    store.audit(req.actor, "skill.reject", `${person.id}/${req.params.sid}`, `${person.name} · ${sk.name}`);
    store.save();
    ok(res, { id: person.id, skill: req.params.sid });
  });

  // 待审核技能列表（主管 / HRBP / COE / 管理员）：成员档案里 pending / self 的技能
  app.get("/api/reviews/pending", (req, res) => {
    const d = store.data;
    if (!["manager", "hrbp", "coe", "admin"].includes(req.roleId)) return fail(res, 403, "FORBIDDEN", "需要主管 / HRBP / COE / 管理员权限");
    let people = activePeople(d);
    const scope = managerOrgScope(req);
    if (scope) people = people.filter((p) => scope.has(p.id) || p.id === req.account.personId);
    const items = [];
    for (const p of people) {
      for (const [sid, e] of Object.entries(p.skills || {})) {
        if (!e || (e.status !== "pending" && e.status !== "self")) continue;
        const sk = (d.skills || []).find((s) => s.id === sid) || { name: sid };
        items.push({
          pid: p.id,
          name: p.name,
          role: p.role,
          sid,
          skill: sk.name,
          level: e.level || 0,
          score: e.score || 0,
          status: e.status,
          leader: e.leader || 0,
          ev: (e.ev || []).slice(0, 3),
        });
      }
    }
    items.sort((a, b) => String(a.name).localeCompare(String(b.name)) || b.score - a.score);
    ok(res, { total: items.length, items });
  });

  // 成长历程：技能分变化历史（scoreHistory）+ 经验事件（xpEvents）
  app.get("/api/people/:pid/growth", (req, res) => {
    const d = store.data;
    const p = d.people.find((x) => x.id === req.params.pid);
    if (!p) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const isSelf = !!req.account.personId && req.account.personId === p.id;
    if (!isSelf && !["manager", "hrbp", "coe", "admin"].includes(req.roleId)) return fail(res, 403, "FORBIDDEN", "无权查看");
    const scope = managerOrgScope(req);
    if (!isSelf && scope && !scope.has(p.id)) return fail(res, 403, "FORBIDDEN", "只能查看自己组织下的成员");
    ok(res, {
      history: p.scoreHistory || [],
      events: (d.xpEvents || []).filter((e) => e.personId === p.id).slice(0, 100),
    });
  });

  // 游戏化面板：玩家等级（XP/称号）/ 成就徽章 / 任务 / 排行榜
  app.get("/api/people/:pid/game", (req, res) => {
    const d = store.data;
    const p = d.people.find((x) => x.id === req.params.pid);
    if (!p) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const isSelf = !!req.account.personId && req.account.personId === p.id;
    if (!isSelf && !["manager", "hrbp", "coe", "admin"].includes(req.roleId)) return fail(res, 403, "FORBIDDEN", "无权查看");
    const scope = managerOrgScope(req);
    if (!isSelf && scope && !scope.has(p.id)) return fail(res, 403, "FORBIDDEN", "只能查看自己组织下的成员");
    ok(res, { player: playerLevel(p), achievements: achievements(d, p), quests: quests(d, p) });
  });

  app.get("/api/leaderboard", (req, res) => {
    let list = leaderboard(store.data);
    // 主管（manager）绑定到有组织的成员 → 排行榜只返回自己组织（含下级）的人
    const scope = managerOrgScope(req);
    if (scope) list = list.filter((x) => scope.has(x.id) || x.id === req.account.personId);
    const orgId = String(req.query.org || "").trim();
    if (orgId) {
      const ids = orgSubtreeIds(store.data, orgId);
      const byId = new Map((store.data.people || []).map((p) => [p.id, p]));
      list = list.filter((x) => {
        const p = byId.get(x.id);
        return p && p.orgId && ids.has(p.orgId);
      });
    }
    ok(res, list);
  });

  // 职业兴趣测评结果（O*NET / RIASEC）：只存一份（当前登录用户）
  app.post("/api/interest/result", (req, res) => {
    const parsed = z
      .object({
        scores: z.record(z.string(), z.number()),
        code: z.string().max(6),
        top: z.array(z.string()).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    store.data.interestResult = { ...parsed.data, at: new Date().toISOString().slice(0, 10), by: req.account.username };
    store.audit(req.actor, "interest.save", "me", parsed.data.code);
    store.save();
    ok(res, store.data.interestResult);
  });

  // 岗位技能矩阵（M2：HRBP / COE 维护）
  // 新增岗位（role:write：HRBP / COE / admin）
  app.post("/api/roles", requirePerm("role:write"), (req, res) => {
    const parsed = z.object({ name: z.string().trim().min(1, "岗位名称必填").max(30), id: z.string().trim().max(20).optional() }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    d.roles = d.roles || [];
    if (d.roles.some((r) => r.name === parsed.data.name)) return fail(res, 409, "CONFLICT", `岗位已存在：${parsed.data.name}`);
    let id = parsed.data.id || `role${d.roles.length + 1}`;
    if (d.roles.some((r) => r.id === id)) {
      let n = 2;
      while (d.roles.some((r) => r.id === `${id}${n}`)) n++;
      id = `${id}${n}`;
    }
    const role = { id, name: parsed.data.name };
    d.roles.push(role);
    store.audit(req.actor, "role.create", role.id, role.name);
    store.save();
    ok(res, role);
  });

  app.put("/api/roles/:rid/reqs", requirePerm("role:write"), (req, res) => {
    const parsed = z
      .object({ reqs: z.array(z.tuple([z.string().min(1), z.number().int().min(1).max(5)])).max(60) })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    if (!d.roles.some((r) => r.id === req.params.rid)) return fail(res, 404, "NOT_FOUND", `未知岗位：${req.params.rid}`);
    const ids = new Set(d.skills.map((s) => s.id));
    const bad = parsed.data.reqs.find(([sid]) => !ids.has(sid));
    if (bad) return fail(res, 400, "VALIDATION", `未知技能：${bad[0]}`);
    const seen = new Set();
    const reqs = parsed.data.reqs.filter(([sid]) => (seen.has(sid) ? false : (seen.add(sid), true)));
    d.roleReqs[req.params.rid] = reqs;
    store.audit(req.actor, "roleReqs.update", req.params.rid, `${reqs.length} 项`);
    store.save();
    ok(res, reqs);
  });

  // ---------------- JD（BOSS 直聘招聘 JD：导入 → 分析 → 一键合入词典/岗位/岗位矩阵） ----------------
  function normalizeJd(raw) {
    const j = raw || {};
    return {
      jobId: String(j.jobId || j.encryptJobId || "").slice(0, 80),
      title: String(j.title || j.jobName || "").slice(0, 120),
      company: (j.company && j.company.name) || (typeof j.company === "string" ? j.company : ""),
      city: (j.location && j.location.cityName) || j.city || "",
      salary: (j.salary && j.salary.raw) || (typeof j.salary === "string" ? j.salary : ""),
      experience: j.experience || "",
      degree: j.degree || "",
      skills: Array.isArray(j.skills) ? j.skills.slice(0, 30).map((x) => String(x).slice(0, 40)) : [],
      description: j.description ? String(j.description).slice(0, 4000) : "",
      url: j.url || "",
      fetchedAt: j.fetchedAt || "",
    };
  }

  // 用 BOSS 登录态直接按关键词拉 JD（BOSS 搜索接口）→ 合并进 store.data.jds
  app.post("/api/boss/jd/search", requirePerm("skill:write"), async (req, res) => {
    const parsed = z
      .object({
        keyword: z.string().trim().min(1).max(40),
        city: z.string().trim().max(12).optional(),
        detail: z.boolean().optional(),
        company: z.string().trim().max(120).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const session = store.data.bossSession;
    if (!session || !session.cookies || !session.cookies.length) {
      return fail(res, 400, "BOSS_LOGIN", "还没有 BOSS 登录态：先在「JD 洞察 → BOSS 扫码登录」里登录");
    }
    try {
      const jobs = await searchBossJd(session, {
        keyword: parsed.data.keyword,
        city: parsed.data.city || "101010100",
        detail: parsed.data.detail !== false,
      });
      // 按公司拉取（keyword=公司名）：只留 brandName 与公司名一致的那些 JD
      const company = parsed.data.company;
      const picked = company ? jobs.filter((x) => x.company === company) : jobs;
      const d = store.data;
      d.jds = d.jds || [];
      let added = 0;
      let updated = 0;
      const touched = [];
      for (const raw of picked) {
        const job = normalizeJd(raw);
        if (!job.jobId && !job.title) continue;
        touched.push(job);
        const idx = d.jds.findIndex((x) => x.jobId === job.jobId);
        if (idx >= 0) {
          d.jds[idx] = job;
          updated++;
        } else {
          d.jds.push(job);
          added++;
        }
      }
      if (d.jds.length > 2000) d.jds = d.jds.slice(-2000);
      // 拉取后自动拆技能标签：BOSS 搜索接口常常不返回 skills，用 AI（失败降级规则关键词）补齐写回 j.skills
      const jdSkills = await extractJdSkillsWithLlm(touched, d.llm);
      for (const it of jdSkills.items || []) {
        const j = d.jds.find((x) => x.jobId === it.jobId);
        if (j && it.skills && it.skills.length) {
          j.skills = [...new Set([...(j.skills || []), ...it.skills])].slice(0, 30);
        }
      }
      store.audit(req.actor, "jd.search", parsed.data.keyword, `+${added} / ~${updated}（共 ${d.jds.length}）；拆技能 ${jdSkills.updated} 条（${jdSkills.mode}）`);
      store.save();
      ok(res, {
        fetched: picked.length,
        added,
        updated,
        total: d.jds.length,
        jdSkills: { mode: jdSkills.mode, model: jdSkills.model || "", updated: jdSkills.updated || 0 },
      });
    } catch (e) {
      store.save(); // 网关校验可能已刷新 session cookie，失败也落盘
      fail(res, 500, "BOSS_JD", `拉取 JD 失败：${e.message}`);
    }
  });

  // 搜索公司（BOSS 联想接口）：按关键词搜公司 → 存 store.data.companies
  app.post("/api/boss/company/search", requirePerm("skill:write"), async (req, res) => {
    const parsed = z.object({ keyword: z.string().trim().min(1).max(40) }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const session = store.data.bossSession;
    if (!session || !session.cookies || !session.cookies.length) {
      return fail(res, 400, "BOSS_LOGIN", "还没有 BOSS 登录态：先在「JD 洞察 → BOSS 扫码登录」里登录");
    }
    try {
      const list = await searchBossCompanies(session, { keyword: parsed.data.keyword });
      const d = store.data;
      d.companies = d.companies || [];
      let added = 0;
      for (const c of list) {
        const hit = d.companies.find((x) => (c.code && x.code === c.code) || x.name === c.name);
        if (hit) Object.assign(hit, c, { at: new Date().toISOString() });
        else {
          d.companies.push({ ...c, keyword: parsed.data.keyword, at: new Date().toISOString() });
          added++;
        }
      }
      store.audit(req.actor, "company.search", parsed.data.keyword, `${list.length} 家（+${added}）`);
      store.save();
      ok(res, { fetched: list.length, added, companies: list, total: d.companies.length });
    } catch (e) {
      store.save();
      fail(res, 500, "BOSS_COMPANY", `搜索公司失败：${e.message}`);
    }
  });

  app.post("/api/jd/analyze", requirePerm("skill:write"), async (req, res) => {
    const d = store.data;
    const jds = d.jds || [];
    if (!jds.length) return fail(res, 400, "VALIDATION", "还没有 JD（先拉取 / 导入）");
    // ① 先给每条 JD 拆出技能（AI 优先，失败降级规则），写回 j.skills
    let jdSkills = null;
    try {
      jdSkills = await extractJdSkillsWithLlm(d.jds, d.llm);
      for (const it of jdSkills.items || []) {
        const j = d.jds.find((x) => x.jobId === it.jobId);
        if (j && it.skills && it.skills.length) {
          j.skills = [...new Set([...(j.skills || []), ...it.skills])].slice(0, 30);
        }
      }
    } catch (e) {
      jdSkills = { mode: "rule", updated: 0, error: String(e.message || e) };
    }
    // ② 再整体分析（技能频次 / 岗位 / 岗位技能矩阵）
    const out = await analyzeJdsWithLlm(d.jds, d.llm);
    store.audit(req.actor, "jd.analyze", "", `${jdSkills.updated || 0} 条 JD 拆技能（${jdSkills.mode}）`);
    store.save();
    ok(res, { ...out, jdSkills: { mode: jdSkills.mode, model: jdSkills.model || "", updated: jdSkills.updated || 0 } });
  });

  app.post("/api/jd/apply", requirePerm("skill:write"), (req, res) => {
    const d = store.data;
    const jds = d.jds || [];
    const body = req.body || {};
    let analysis = null;
    if (body.analysis && Array.isArray(body.analysis.skills) && Array.isArray(body.analysis.roles)) {
      const skills = body.analysis.skills
        .map((x) => ({ name: String((x && x.name) || "").trim().slice(0, 40), count: Math.max(1, Number(x && x.count) || 1) }))
        .filter((x) => x.name);
      const roles = body.analysis.roles
        .map((r) => ({
          id: String((r && r.id) || ""),
          name: String((r && r.name) || ""),
          reqs: ((r && r.reqs) || [])
            .map((q) => ({ skill: String((q && q.skill) || "").trim().slice(0, 40), min: Math.max(1, Math.min(5, Number(q && q.min) || 2)) }))
            .filter((q) => q.skill),
        }))
        .filter((r) => r.id && r.reqs.length);
      if (skills.length || roles.length) analysis = { jobs: jds.length, skills, roles };
    }
    if (!analysis) {
      if (!jds.length) return fail(res, 400, "VALIDATION", "还没有 JD（先拉取 / 导入）");
      analysis = analyzeJds(jds);
    }
    const out = applyJdAnalysis(d, analysis);
    store.audit(req.actor, "jd.apply", "", `技能 +${out.addedSkills.length} / 岗位 +${out.addedRoles.length}`);
    store.save();
    ok(res, { ...out, totalSkills: d.skills.length, roles: d.roles.length });
  });

  // 公司对标：某公司的 JD 技能要求 vs 我们的岗位技能矩阵（roleReqs）→ 建议新增 / 提升
  app.post("/api/jd/benchmark", requirePerm("skill:write"), (req, res) => {
    const parsed = z.object({ company: z.string().trim().min(1).max(120) }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const company = parsed.data.company;
    const jobs = (d.jds || []).filter((j) => j.company === company);
    if (!jobs.length) return fail(res, 400, "VALIDATION", `还没有「${company}」的 JD（先按公司拉取）`);
    const out = analyzeJds(jobs);
    const diffs = [];
    for (const r of out.roles) {
      const ours = new Map((d.roleReqs[r.id] || []).map(([sid, min]) => [sid, min]));
      for (const q of r.reqs) {
        const sk = findSkillByName(d.skills, q.skill);
        const ourMin = sk ? ours.get(sk.id) || 0 : 0;
        const action = ourMin === 0 ? "add" : q.min > ourMin ? "raise" : "keep";
        if (action === "keep") continue;
        diffs.push({ roleId: r.id, roleName: r.name, skill: q.skill, skillId: sk ? sk.id : "", ours: ourMin, theirs: q.min, action });
      }
    }
    ok(res, { company, jobs: jobs.length, skills: out.skills, roles: out.roles, diffs });
  });

  // ---------- O*NET 基准（V2 spec: .project/specs/onet-baseline/spec.md） ----------
  const hasOnet = () => (store.data.pluginInstalled || []).includes("onet");
  const onetFail = (res) => fail(res, 400, "ONET_NOT_INSTALLED", "先在 系统 → 插件 安装 O*NET 插件");

  app.get("/api/onet/overview", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const roles = Object.entries(ROLE_SOC).map(([id, soc]) => {
      const r = (d.roles || []).find((x) => x.id === id);
      const b = roleBaseline(id, d);
      return { id, name: r ? r.name : id, soc, title: b ? b.soc.title : "", diffs: b ? b.diffs.length : 0 };
    });
    const confirmed = d.onetAlign || [];
    const keys = new Set(confirmed.map((a) => [a.skillId, a.soc, a.element, a.kind].join("|")));
    const candidates = ruleAnchorCandidates(d.skills).filter((c) => !keys.has([c.skillId, c.soc, c.element, c.kind].join("|")));
    ok(res, { stats: onetTotals(), roles, align: { confirmed: confirmed.length, candidates: candidates.length } });
  });

  app.get("/api/onet/baseline/:roleId", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const b = roleBaseline(req.params.roleId, d);
    if (!b) return fail(res, 400, "VALIDATION", "该岗位还没有 O*NET 映射");
    const role = (d.roles || []).find((x) => x.id === req.params.roleId) || { id: req.params.roleId, name: req.params.roleId };
    ok(res, { role, ...b });
  });

  app.post("/api/onet/baseline/:roleId/apply", requirePerm("skill:write"), (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const parsed = z.object({ skillIds: z.array(z.string().min(1)).min(1).max(100) }).safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const roleId = req.params.roleId;
    const b = roleBaseline(roleId, d);
    if (!b) return fail(res, 400, "VALIDATION", "该岗位还没有 O*NET 映射");
    const allowed = new Set(b.diffs.map((x) => x.skillId));
    const bad = parsed.data.skillIds.filter((x) => !allowed.has(x));
    if (bad.length) return fail(res, 400, "VALIDATION", `这些技能不在可合入差异里：${bad.join(", ")}`);
    const out = applyBaseline(d.roleReqs[roleId] || [], b.diffs, parsed.data.skillIds);
    d.roleReqs[roleId] = out.reqs;
    const hitList = [...out.added, ...out.raised].map((x) => `${x.skillId} ${x.skill} L${x.to}`).join("、") || "无";
    store.audit(req.actor, "onet.baseline.apply", roleId, `${roleId} 新增 ${out.added.length} / 提升 ${out.raised.length}：${hitList}`);
    store.save();
    ok(res, { added: out.added, raised: out.raised, skipped: out.skipped });
  });

  app.get("/api/onet/anchors", (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const d = store.data;
    const o = getOnet();
    const names = new Map((d.skills || []).map((s) => [s.id, s.name]));
    const confirmed = (d.onetAlign || []).map((a) => ({
      ...a,
      skill: names.get(a.skillId) || a.skillId,
      title: (o.occupations.get(a.soc) || {}).title || "",
    }));
    const keys = new Set((d.onetAlign || []).map((a) => [a.skillId, a.soc, a.element, a.kind].join("|")));
    const candidates = ruleAnchorCandidates(d.skills).filter((c) => !keys.has([c.skillId, c.soc, c.element, c.kind].join("|")));
    ok(res, { confirmed, candidates });
  });

  app.post("/api/onet/anchors/confirm", requirePerm("skill:write"), (req, res) => {
    if (!hasOnet()) return onetFail(res);
    const parsed = z
      .object({
        skillId: z.string().min(1),
        soc: z.string().min(1),
        element: z.string().min(1),
        kind: z.enum(["skill", "knowledge", "tech"]),
        source: z.string().max(20).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const { skillId, soc, element, kind } = parsed.data;
    const d = store.data;
    const skill = (d.skills || []).find((s) => s.id === skillId);
    if (!skill) return fail(res, 400, "VALIDATION", `未知技能 ${skillId}`);
    if (!Object.values(ROLE_SOC).includes(soc)) return fail(res, 400, "VALIDATION", `soc 不在 6 个岗位映射里：${soc}`);
    const o = getOnet();
    const bucket = kind === "skill" ? o.skills : kind === "knowledge" ? o.knowledge : null;
    const exists = kind === "tech" ? (o.tech.get(soc) || []).some((t) => t.name === element) : !!(bucket && bucket.get(soc) && bucket.get(soc).has(element));
    if (!exists) return fail(res, 400, "VALIDATION", `该 SOC 的 ${kind} 里没有要素：${element}`);
    const key = [skillId, soc, element, kind].join("|");
    const dup = (d.onetAlign || []).find((a) => [a.skillId, a.soc, a.element, a.kind].join("|") === key);
    if (dup) return ok(res, { align: dup, ref: null });
    const title = (o.occupations.get(soc) || {}).title || "";
    const label = { skill: "Skills", knowledge: "Knowledge", tech: "Technology" }[kind];
    const align = { skillId, soc, element, kind, source: parsed.data.source || "rule", by: req.actor, at: new Date().toISOString() };
    const ref = {
      t: "O*NET",
      text: `${soc.replace(/\.00$/, "")} ${title} — ${label}: ${element}`,
      url: `https://www.onetonline.org/link/summary/${soc}`,
    };
    d.onetAlign = [...(d.onetAlign || []), align];
    skill.refs = [...(skill.refs || []), ref];
    const zh = { skill: "技能", knowledge: "知识", tech: "技术" }[kind];
    store.audit(req.actor, "onet.anchor.confirm", skillId, `${skillId} ${skill.name} ← ${soc} · ${zh}：${element}`);
    store.save();
    ok(res, { align, ref });
  });

  // 我的采集凭据（per-person：每个人填自己的 git/jixiao/tengyun/wiki token；别人看不到）
  const credsSchema = z.object({
    gitToken: z.string().trim().max(1000).optional(),
    jixiaoToken: z.string().trim().max(4000).optional(),
    tengyunMcpUrl: z.string().trim().max(500).optional(),
    wikiMcpUrl: z.string().trim().max(500).optional(),
    jiraMcpUrl: z.string().trim().max(500).optional(),
  });

  app.put("/api/me/creds", async (req, res) => {
    const d = store.data;
    const person = d.people.find((p) => p.id === req.account.personId);
    if (!person) return fail(res, 400, "VALIDATION", "还没有个人档案：先完成初始化问卷");
    const parsed = credsSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    person.creds = { ...(person.creds || {}) };
    const changed = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v === undefined) continue;
      if (v) {
        person.creds[k] = v;
        changed.push(k);
      } else {
        delete person.creds[k];
      }
    }
    store.audit(req.actor, "me.creds.update", person.id, changed.join(", ") || "（清空）");
    store.save();
    // 保存后自动采集：配了 tengyun / wiki 的 MCP 地址就自动抓（单个失败不影响另一个）
    let collect = null;
    try {
      collect = await collectForPerson(store.data, person);
    } catch (e) {
      collect = { error: String(e.message || e) };
    }
    store.save();
    ok(res, { creds: person.creds, collect });
  });

  // 手动「重新采集」本人的工时系统 / wiki 数据（也可由上面保存 creds 自动触发）
  app.post("/api/me/collect", async (req, res) => {
    const d = store.data;
    const person = d.people.find((p) => p.id === req.account.personId);
    if (!person) return fail(res, 400, "VALIDATION", "还没有个人档案：先完成初始化问卷");
    const out = await collectForPerson(d, person);
    if (!out) return fail(res, 400, "VALIDATION", "还没有配置任何采集凭据（我的档案 → 采集配置）");
    store.audit(req.actor, "me.collect", person.id, JSON.stringify(out).slice(0, 200));
    store.save();
    ok(res, out);
  });

  // BOSS 直聘扫码登录（招聘 JD 数据源，COE / 管理员用；全局一份登录态）
  app.post("/api/boss/qr", requirePerm("skill:write"), async (req, res) => {
    try {
      const out = await startBossQrLogin(req.account.id);
      ok(res, out);
    } catch (e) {
      fail(res, 500, "BOSS_LOGIN", `二维码生成失败：${e.message}`);
    }
  });

  app.get("/api/boss/qr/status", requirePerm("skill:write"), async (req, res) => {
    try {
      const out = await pollBossQrLogin(req.account.id);
      if (out.status === "ok") {
        store.data.bossSession = { ...out.session, by: req.actor };
        store.audit(req.actor, "boss.login", "", `cookies ${out.session.cookies.length}`);
        store.save();
        return ok(res, { status: "ok" });
      }
      ok(res, { status: out.status, error: out.error });
    } catch (e) {
      fail(res, 500, "BOSS_LOGIN", `扫码状态查询失败：${e.message}`);
    }
  });

  app.post("/api/boss/qr/cancel", requirePerm("skill:write"), async (req, res) => {
    await closeBossLogin(req.account.id);
    ok(res, { ok: true });
  });

  // BOSS 手机号 + 验证码登录（极验用 ttshitu 解）：先发送验证码，再提交验证码登录
  app.post("/api/boss/sms/send", requirePerm("skill:write"), async (req, res) => {
    const parsed = z.object({ phone: z.string().trim().regex(/^1[3-9]\d{9}$/, "手机号格式不对") }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    try {
      const out = await startBossSmsLogin(req.account.id, parsed.data.phone);
      store.audit(req.actor, "boss.sms.send", "", parsed.data.phone.replace(/(\d{3})\d{4}(\d{4})/, "$1****$2"));
      ok(res, out);
    } catch (e) {
      fail(res, 500, "BOSS_LOGIN", `发送验证码失败：${e.message}`);
    }
  });

  app.post("/api/boss/sms/verify", requirePerm("skill:write"), async (req, res) => {
    const parsed = z.object({ code: z.string().trim().min(4).max(8) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    try {
      const out = await verifyBossSmsLogin(req.account.id, parsed.data.code);
      store.data.bossSession = { ...out.session, by: req.actor };
      store.audit(req.actor, "boss.login", "", `sms · cookies ${out.session.cookies.length}`);
      store.save();
      ok(res, { status: "ok" });
    } catch (e) {
      fail(res, 500, "BOSS_LOGIN", `登录失败：${e.message}`);
    }
  });

  // ---------------- staffing ----------------
  app.post("/api/staffing/match", requirePerm("project:write"), (req, res) => {
    const parsed = z.object({ projectId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.projects.find((x) => x.id === parsed.data.projectId);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    const active = activePeople(d);
    const ranked = rankCandidates(active, p.need);
    const teamPeople = active.filter((x) => (p.team || []).includes(x.id));
    const gaps = computeGaps(p.need, teamPeople);
    ok(res, { projectId: p.id, ranked, gaps });
  });

  app.post("/api/staffing/auto", requirePerm("project:write"), (req, res) => {
    const parsed = z.object({ projectId: z.string().min(1), selected: z.array(z.string()).optional() }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const p = d.projects.find((x) => x.id === parsed.data.projectId);
    if (!p) return fail(res, 404, "NOT_FOUND", "项目不存在");
    ok(res, { team: autoPick(activePeople(d), p.need, parsed.data.selected || p.team || []) });
  });

  // ---------------- performance ----------------
  // 绩效反馈与改进：领导（或 HR）在反馈阶段给成员写改进建议（可指向某技能与目标等级，对齐天赋树）
  app.post("/api/performance/feedback", requirePerm("perf:write"), (req, res) => {
    const parsed = z
      .object({
        to: z.string().trim().min(1),
        text: z.string().trim().min(1).max(1000),
        skill: z.string().trim().max(20).optional(),
        targetLevel: z.number().int().min(0).max(5).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const person = (d.people || []).find((x) => x.id === parsed.data.to);
    if (!person) return fail(res, 404, "NOT_FOUND", "成员不存在");
    const isLeader = ["manager", "hrbp", "coe", "admin"].includes(req.roleId);
    if (!isLeader) return fail(res, 403, "FORBIDDEN", "只有主管 / HR / COE / 管理员可以写反馈");
    const scope = managerOrgScope(req);
    if (scope && !scope.has(person.id)) return fail(res, 403, "FORBIDDEN", "只能给自己组织下的成员写反馈");
    if (parsed.data.skill && !d.skills.some((s) => s.id === parsed.data.skill)) return fail(res, 400, "VALIDATION", "技能不存在");
    d.perf = d.perf || {};
    d.perf.feedback = d.perf.feedback || [];
    const item = {
      id: `FB${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString().slice(0, 10),
      by: req.actor,
      to: person.id,
      toName: person.name,
      text: parsed.data.text,
      ...(parsed.data.skill ? { skill: parsed.data.skill } : {}),
      ...(parsed.data.targetLevel ? { targetLevel: parsed.data.targetLevel } : {}),
    };
    d.perf.feedback.unshift(item);
    d.perf.feedback = d.perf.feedback.slice(0, 200);
    const sk = parsed.data.skill ? d.skills.find((s) => s.id === parsed.data.skill) : null;
    store.audit(req.actor, "perf.feedback.add", person.id, `${person.name}${sk ? " · " + sk.name : ""}：${parsed.data.text.slice(0, 60)}`);
    store.save();
    ok(res, item);
  });

  app.post("/api/performance/suggestions/:id/confirm", requirePerm("suggest:confirm"), (req, res) => {
    const d = store.data;
    const s = d.perf.skillSuggestions.find((x) => x.id === req.params.id);
    if (!s) return fail(res, 404, "NOT_FOUND", "建议不存在");
    if (s.status === "confirmed") return fail(res, 409, "CONFLICT", "该建议已确认");
    s.status = "confirmed";
    s.confirmedAt = new Date().toISOString().slice(0, 10);
    // 回流到本人技能档案（仅追加证据，不改等级）
    const sid = String(s.to || "").split(/\s+/)[0];
    const me = d.people.find((p) => p.isMe);
    if (me && sid && me.skills && me.skills[sid]) {
      me.skills[sid].ev = me.skills[sid].ev || [];
      me.skills[sid].ev.push({ t: "AI 抽取", d: s.confirmedAt, text: s.from });
    }
    store.audit(req.actor, "suggestion.confirm", s.id, s.to);
    store.save();
    ok(res, s);
  });

  app.post("/api/performance/suggestions/:id/reject", requirePerm("suggest:confirm"), (req, res) => {
    const d = store.data;
    const s = d.perf.skillSuggestions.find((x) => x.id === req.params.id);
    if (!s) return fail(res, 404, "NOT_FOUND", "建议不存在");
    s.status = "rejected";
    store.audit(req.actor, "suggestion.reject", s.id, s.to);
    store.save();
    ok(res, s);
  });

  app.post("/api/performance/checkins", requirePerm("perf:write"), (req, res) => {
    const parsed = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式 YYYY-MM-DD"),
        stage: z.string().trim().min(1).max(20),
        text: z.string().trim().min(1).max(300),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    const item = { ...parsed.data, state: "done" };
    d.perf.checkins.push(item);
    d.perf.checkins.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    store.audit(req.actor, "perf.checkin.add", parsed.data.date, parsed.data.text);
    store.save();
    ok(res, item);
  });

  app.put("/api/performance/retro", requirePerm("perf:write"), (req, res) => {
    const parsed = z.object({ note: z.string().max(2000) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION", zodMessage(parsed.error));
    const d = store.data;
    d.perf.retroNote = parsed.data.note;
    d.perf.retroUpdatedAt = new Date().toISOString().slice(0, 10);
    store.audit(req.actor, "perf.retro.save", "retro", `${parsed.data.note.length} 字`);
    store.save();
    ok(res, { retroNote: d.perf.retroNote, updatedAt: d.perf.retroUpdatedAt });
  });

  // ---------------- admin (plugins 见上) ----------------
  app.post("/api/admin/reset", requirePerm("*"), (req, res) => {
    store.reset();
    store.audit(req.actor, "admin.reset", "", "");
    ok(res, { reset: true });
  });

  // ---------------- export / import（一键导出 / 一键导入全部数据） ----------------
  app.get("/api/export", requirePerm("*"), (req, res) => {
    const d = store.data;
    ok(res, {
      format: "skillgraph-export-v1",
      exportedAt: new Date().toISOString(),
      meta: d.meta,
      categories: d.categories,
      levels: d.levels,
      skills: d.skills,
      roles: d.roles,
      roleReqs: d.roleReqs,
      people: d.people,
      projects: d.projects,
      perf: d.perf,
      skillCandidates: d.skillCandidates || [],
    });
  });

  app.post("/api/import", requirePerm("*"), (req, res) => {
    const bundle = req.body && req.body.data ? req.body.data : req.body;
    const errs = validateImportBundle(bundle);
    if (errs.length) return fail(res, 400, "VALIDATION", errs.join("; "));
    store.replace({
      meta: bundle.meta,
      categories: bundle.categories,
      levels: bundle.levels,
      skills: bundle.skills,
      roles: bundle.roles,
      roleReqs: bundle.roleReqs,
      people: bundle.people,
      projects: bundle.projects,
      perf: bundle.perf || {},
      skillCandidates: bundle.skillCandidates || [],
      audits: store.data.audits || [],
      users: store.data.users || [],
      sessions: store.data.sessions || {},
      pluginConfig: store.data.pluginConfig || {},
      pluginInstalled: store.data.pluginInstalled || [],
      interestResult: store.data.interestResult || null,
    });
    store.audit(req.actor, "data.import", "", `${bundle.skills.length} 技能 / ${bundle.people.length} 人 / ${bundle.projects.length} 项目`);
    ok(res, { skills: bundle.skills.length, people: bundle.people.length, projects: bundle.projects.length });
  });

  // 404 for unknown API
  app.use("/api", (req, res) => fail(res, 404, "NOT_FOUND", `API 不存在：${req.method} ${req.originalUrl}`));

  // 统一错误处理
  app.use((err, req, res, next) => {
    console.error("[error]", err);
    if (res.headersSent) return next(err);
    fail(res, 500, "INTERNAL", "服务内部错误");
  });

  return app;
}
