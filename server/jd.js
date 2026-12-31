/**
 * BOSS 直聘招聘 JD → 技能词典 / 岗位 / 岗位技能矩阵（规则分析，不依赖 LLM）。
 * 输入：store.data.jds（POST /api/boss/jd/search 拉取，归一化后的子集）
 */

import { callLlm, parseJsonLoose } from "./ai.js";
import { findSkillByName } from "./standards.js";
import { splitSkillName } from "./skillname.js";
import { findSimilarSkill, rememberAlias } from "./skillgrep.js";

/** 常见技能关键词（中英混写）——从 JD 标题 + 描述 + skills 标签里提取 */
export const JD_SKILL_KEYWORDS = [
  "云安全", "云安全平台", "CWPP", "云原生安全", "CIEM", "Kubernetes", "K8s", "Docker", "容器", "云原生", "OpenStack",
  "Terraform", "Helm", "Ansible", "Go", "Golang", "Java", "Python", "Rust", "C++", "PHP", "Vue", "React",
  "Node.js", "Spring Boot", "gRPC", "微服务", "MySQL", "PostgreSQL", "Redis", "Elasticsearch", "ClickHouse",
  "Kafka", "消息队列", "中间件", "Nginx", "Linux", "Windows", "网络", "防火墙", "WAF", "零信任",
  "渗透测试", "漏洞挖掘", "代码审计", "应急响应", "安全运营", "等保", "合规", "数据安全", "身份认证", "IAM",
  "SOC", "SIEM", "EDR", "自动化测试", "性能测试", "单元测试", "CI/CD", "DevOps", "Jenkins", "Git",
  "监控", "告警", "可观测", "SRE", "交付", "实施", "架构设计", "技术方案", "需求分析", "产品设计",
  "项目管理", "敏捷", "AI", "大模型", "Agent", "数据建模", "算法",
];

/** 岗位分类规则：按 JD 标题（或描述）关键词 → 6 类岗位 */
export const JD_ROLE_RULES = [
  { id: "sec", name: "安全研究", keys: ["安全", "渗透", "信安", "安全研究", "安全运营", "漏洞", "红队", "蓝队"] },
  { id: "qa", name: "测试", keys: ["测试", "qa", "质量"] },
  { id: "frontend", name: "前端开发", keys: ["前端", "web", "vue", "react"] },
  { id: "backend", name: "后端开发", keys: ["后端", "服务端", "java", "golang", "go", "python", "c++", "开发工程师"] },
  { id: "ops", name: "运维/交付", keys: ["运维", "交付", "实施", "sre", "devops", "网络", "系统管理员"] },
  { id: "pm", name: "产品/项目管理", keys: ["产品", "项目", "pm", "经理"] },
];

/** 关键词 → 技能类别（7 类，和词典一致） */
export const SKILL_CATEGORY_RULES = [
  { cat: "云安全", words: ["云安全", "云安全平台", "CWPP", "云原生安全", "CIEM", "Kubernetes", "K8s", "Docker", "容器", "云原生", "OpenStack", "Terraform", "Helm", "Ansible", "防火墙", "WAF", "零信任", "渗透测试", "漏洞挖掘", "代码审计", "应急响应", "安全运营", "等保", "合规", "数据安全", "身份认证", "IAM", "SOC", "SIEM", "EDR"] },
  { cat: "后端", words: ["Go", "Golang", "Java", "Python", "Rust", "C++", "PHP", "Spring Boot", "gRPC", "微服务", "MySQL", "PostgreSQL", "Redis", "Elasticsearch", "ClickHouse", "Kafka", "消息队列", "中间件", "Nginx"] },
  { cat: "前端", words: ["Vue", "React", "Node.js"] },
  { cat: "测试", words: ["自动化测试", "性能测试", "单元测试"] },
  { cat: "运维交付", words: ["CI/CD", "DevOps", "Jenkins", "Linux", "Windows", "网络", "监控", "告警", "可观测", "SRE", "交付", "实施"] },
  { cat: "产品/项目管理", words: ["需求分析", "产品设计", "项目管理", "敏捷"] },
  { cat: "通用能力", words: ["Git", "架构设计", "技术方案", "AI", "大模型", "Agent", "数据建模", "算法"] },
];

export function categoryOfKeyword(kw) {
  const low = String(kw || "").toLowerCase();
  for (const r of SKILL_CATEGORY_RULES) {
    if (r.words.some((w) => String(w).toLowerCase() === low || low.includes(String(w).toLowerCase()) || String(w).toLowerCase().includes(low))) return r.cat;
  }
  return "通用能力";
}

export function ensureCategory(d, cat) {
  if (!Array.isArray(d.categories)) d.categories = [];
  if (cat && !d.categories.includes(cat)) d.categories.push(cat);
}

/** 单条 JD 的技能集合 */
export function skillsOfJob(job) {
  const out = new Set();
  for (const s of job.skills || []) {
    const v = String(s || "").trim();
    if (v) out.add(v);
  }
  const text = `${job.title || ""} ${job.description || ""}`;
  const low = text.toLowerCase();
  for (const kw of JD_SKILL_KEYWORDS) {
    if (low.includes(kw.toLowerCase())) out.add(kw);
  }
  return [...out];
}

/** 单条 JD 的岗位归属（按标题优先，其次描述） */
export function roleOfJob(job) {
  for (const part of [job.title || "", job.description || ""]) {
    const low = String(part).toLowerCase();
    for (const r of JD_ROLE_RULES) {
      if (r.keys.some((k) => low.includes(k.toLowerCase()))) return r;
    }
  }
  return null;
}

/**
 * 分析 JD：技能频次 + 岗位技能要求（min 1–3）。
 * 返回 { jobs, skills: [{name,count}], roles: [{id,name,jobs,reqs:[{skill,min,count}]}] }
 */
export function analyzeJds(jds) {
  const jobs = jds || [];
  const skillCount = new Map();
  const byRole = new Map(); // roleId -> { role, jobs, skills: Map<name,count> }

  for (const job of jobs) {
    const skills = skillsOfJob(job);
    for (const s of skills) skillCount.set(s, (skillCount.get(s) || 0) + 1);
    const role = roleOfJob(job);
    if (!role) continue;
    let entry = byRole.get(role.id);
    if (!entry) {
      entry = { role, jobs: 0, skills: new Map() };
      byRole.set(role.id, entry);
    }
    entry.jobs++;
    for (const s of skills) entry.skills.set(s, (entry.skills.get(s) || 0) + 1);
  }

  const skills = [...skillCount.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 60);

  const roles = [...byRole.values()]
    .map((e) => {
      const reqs = [...e.skills.entries()]
        .map(([skill, count]) => {
          const ratio = count / Math.max(1, e.jobs);
          return { skill, count, min: ratio >= 0.6 ? 3 : ratio >= 0.3 ? 2 : 1 };
        })
        .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill))
        .slice(0, 10);
      return { id: e.role.id, name: e.role.name, jobs: e.jobs, reqs };
    })
    .sort((a, b) => b.jobs - a.jobs);

  return { jobs: jobs.length, skills, roles };
}

/** 把分析结果合入词典 skills / 岗位 roles / 岗位技能矩阵 roleReqs（已存在的不重复加） */
export function applyJdAnalysis(d, analysis) {
  const addedSkills = [];
  const addedRoles = [];
  const ensureSkill = (name) => {
    const found = findSkillByName(d.skills, name); // 名称 + 别名都算命中，命中就复用不新建
    if (found) return found.id;
    // 否则用 sgrep 语义 + 关键词混合搜一次相似技能（命中强信号 → 复用并记别名，不新建）
    const sim = findSimilarSkill(d, name);
    if (sim) {
      rememberAlias(sim.skill, name);
      return sim.skill.id;
    }
    let n = d.skills.length + 1;
    while (d.skills.some((s) => s.id === `SK${String(n).padStart(2, "0")}`)) n++;
    const id = `SK${String(n).padStart(2, "0")}`;
    const cat = categoryOfKeyword(name);
    ensureCategory(d, cat);
    d.skills.push({
      id,
      name,
      cat,
      def: `${name}（从招聘 JD 提取，待 COE 补充定义与 L1–L5）`,
      src: ["JD"],
      verified: false,
    });
    addedSkills.push(name);
    return id;
  };

  for (const sk of analysis.skills || []) ensureSkill(sk.name);

  for (const r of analysis.roles || []) {
    if (!d.roles.some((x) => x.id === r.id)) {
      d.roles.push({ id: r.id, name: r.name });
      addedRoles.push(r.name);
    }
    const cur = d.roleReqs[r.id] || [];
    const map = new Map(cur.map(([sid, min]) => [sid, min]));
    for (const req of r.reqs || []) {
      const sid = ensureSkill(req.skill);
      map.set(sid, Math.max(map.get(sid) || 0, Number(req.min) || 1));
    }
    d.roleReqs[r.id] = [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  }

  return { addedSkills, addedRoles };
}


export function sanitizeLlmAnalysis(parsed, rule) {
  const ROLE_IDS = new Set(["sec", "qa", "frontend", "backend", "ops", "pm"]);
  // 技能名统一走 splitSkillName：拒绝/拆开「A/B」「X（Y/Z）」「A与B」这类拼接名（≤20 字）
  const seenSkill = new Set();
  const skills = [];
  for (const x of Array.isArray(parsed.skills) ? parsed.skills : []) {
    const it = typeof x === "string" ? { name: x } : x || {};
    const count = Math.max(1, Math.min(999, Number(it.count) || 1));
    for (const name of splitSkillName(it.name)) {
      const low = name.toLowerCase();
      if (seenSkill.has(low)) continue;
      seenSkill.add(low);
      skills.push({ name, count });
    }
  }
  const roles = (Array.isArray(parsed.roles) ? parsed.roles : [])
    .map((r) => {
      const id = String((r && r.id) || "").trim();
      if (!ROLE_IDS.has(id)) return null;
      const reqs = [];
      for (const q of Array.isArray(r.reqs) ? r.reqs : []) {
        const it = typeof q === "string" ? { skill: q } : q || {};
        const min = Math.max(1, Math.min(5, Math.round(Number(it.min) || 2)));
        const count = Math.max(1, Number(it.count) || 1);
        for (const skill of splitSkillName(it.skill)) reqs.push({ skill, min, count });
      }
      if (!reqs.length) return null;
      return { id, name: (rule.roles.find((x) => x.id === id) || {}).name || String(r.name || id), jobs: Math.max(1, Number(r.jobs) || 1), reqs: reqs.slice(0, 15) };
    })
    .filter(Boolean)
    .slice(0, 6);
  if (!skills.length && !roles.length) return null;
  return { jobs: rule.jobs, skills: skills.slice(0, 60), roles };
}

/**
 * JD 分析：配了 LLM（页面 模型配置 / ANTHROPIC_*）就调 LLM，否则（或失败）退回规则分析。
 * 返回 { jobs, skills:[{name,count}], roles:[{id,name,jobs,reqs:[{skill,min,count}]}], mode, model? }
 */
export async function analyzeJdsWithLlm(jds, llm) {
  const rule = analyzeJds(jds);
  const sample = (jds || []).slice(0, 16).map((j) => ({
    title: j.title || "",
    skills: (j.skills || []).slice(0, 6), // 每条 JD 拆出的技能已很多，抽样控制在 6 个内
  }));
  const prompt = `你是网络安全企业的人力资源技能分析助手。下面是 ${jds.length} 条招聘 JD（title / skills / description 摘要，JSON）：
${JSON.stringify(sample)}

请分析这些 JD，只输出 JSON（不要解释），格式：
{"skills":[{"name":"技能名","count":命中JD数}],"roles":[{"id":"sec|qa|frontend|backend|ops|pm","name":"安全研究|测试|前端开发|后端开发|运维/交付|产品/项目管理","jobs":JD数,"reqs":[{"skill":"技能名","min":1-5}]}]}

要求：
1. skills 是 JD 里出现的关键技能（中英混合，最多 40 个），count 为估计命中的 JD 数；按 count 从高到低。
2. roles 只用这 6 个 id/name；reqs 是该岗位最需要的技能（最多 10 个），min 为 1-5 的岗位要求等级。
3. 只根据给出的 JD 内容，不要编造。
4. 技能名只写一个具体技能，≤20 字：不要用括号、斜杠、逗号、顿号、分号、与/和 把多个技能拼在一起（如「云原生部署（K8s/Helm）」「Docker/Kubernetes」「数据库与 SQL 优化」）；遇到这种情况请拆成多条分别输出（云原生部署、K8s、Helm；Docker、Kubernetes；数据库、SQL 优化）。CI/CD、C++ 这类固定写法除外。`;
  try {
    const res = await callLlm(llm, prompt, { maxTokens: 16000, timeoutMs: 150000 }); // k2.x 思考也占 max_tokens
    if (!res || !res.text) return { ...rule, mode: "rule", error: "LLM 无文本返回（max_tokens 可能被 thinking 用尽）" };
    const parsed = parseJsonLoose(res.text);
    const out = parsed && sanitizeLlmAnalysis(parsed, rule);
    if (!out) throw new Error("LLM 返回格式不符合要求");
    return { ...out, mode: "llm", model: res.model };
  } catch (e) {
    return { ...rule, mode: "rule", error: String(e && e.message ? e.message : e) };
  }
}

// ---------------- 每条 JD 拆技能（AI 优先，规则降级） ----------------

/** 规则：从 JD 标题 / 标签 / 描述里抽技能关键词 */
export function extractJdSkillsByRule(job) {
  const text = `${job.title || ""} ${(job.skills || []).join(" ")} ${job.description || ""}`.toLowerCase();
  const out = [];
  for (const kw of JD_SKILL_KEYWORDS) if (text.includes(kw.toLowerCase())) out.push(kw);
  return [...new Set(out)].slice(0, 20);
}

export function buildJdSkillsPrompt(jobs) {
  const lines = jobs
    .map((j) =>
      JSON.stringify({
        jobId: j.jobId,
        title: j.title || "",
        skills: j.skills || [],
        description: String(j.description || "").replace(/\s+/g, " ").slice(0, 500),
      })
    )
    .join("\n");
  return `你是招聘 JD 技能分析助手。请为下面每条招聘 JD 拆出技能清单（每个 JD 6-15 个具体技能，中英混合）。

JD 列表（每行一个 JSON：jobId / title / skills(已有标签) / description(前 500 字)）：
${lines}

只输出 JSON，不要解释：
{"jobs":[{"jobId":"...","skills":["技能1","技能2"]}]}

要求：
1. 每条 JD 必须返回一条；skills 6-15 个，按重要度排序。
2. 从 title + skills + description 综合判断；description 为空也要从 title 推断（例如「安全架构师」→ 云安全平台、云安全、安全架构、等保合规、云原生安全）。
3. 技能名用行业通用说法（Kubernetes / Go / 云安全平台 / 渗透测试 / 等保合规 …），≤20 字；不要「沟通能力」「团队协作」这类泛词。
4. 技能名只写一个具体技能：不要用括号、斜杠、逗号、顿号、分号、与/和 把多个技能拼在一起（如「Docker/Kubernetes」「云原生部署（K8s/Helm）」）；多项请拆成多个技能分开列出。CI/CD、C++ 这类固定写法除外。
5. 不要编造 JD 里完全没有依据的方向。`;
}

export function sanitizeJdSkills(parsed, validIds) {
  const rows = parsed && Array.isArray(parsed.jobs) ? parsed.jobs : [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const jobId = String(r.jobId || "").trim();
    if (!jobId || (validIds && !validIds.has(jobId))) continue;
    const skills = [];
    const seen = new Set();
    for (const x of Array.isArray(r.skills) ? r.skills : []) {
      for (const name of splitSkillName(x)) {
        const low = name.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        skills.push(name);
      }
    }
    if (skills.length) out.push({ jobId, skills: skills.slice(0, 20) });
  }
  return out;
}

/** 为每条 JD 拆技能：LLM 优先（分批 8 条），失败/未配 → 规则关键词。 */
export async function extractJdSkillsWithLlm(jds, llm, { batchSize = 8 } = {}) {
  const list = (jds || []).filter((j) => j && j.jobId);
  const validIds = new Set(list.map((j) => j.jobId));
  const got = new Map();
  let model = "";
  let usedLlm = false;
  try {
    for (let i = 0; i < list.length; i += batchSize) {
      const batch = list.slice(i, i + batchSize);
      const res = await callLlm(llm, buildJdSkillsPrompt(batch), { maxTokens: 8000, timeoutMs: 120000 });
      if (!res || !res.text) continue;
      model = res.model || model;
      const rows = sanitizeJdSkills(parseJsonLoose(res.text), validIds);
      if (rows.length) usedLlm = true;
      for (const r of rows) got.set(r.jobId, r.skills);
    }
  } catch {
    /* 整体失败 → 全走规则 */
  }
  const items = list.map((j) => {
    const ai = got.get(j.jobId);
    return { jobId: j.jobId, skills: ai && ai.length ? ai : extractJdSkillsByRule(j) };
  });
  return { mode: usedLlm ? "llm" : "rule", ...(model ? { model } : {}), items, updated: items.length };
}
