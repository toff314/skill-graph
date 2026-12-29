/**
 * BOSS 直聘招聘 JD → 技能词典 / 岗位 / 岗位技能矩阵（规则分析，不依赖 LLM）。
 * 输入：store.data.jds（由 POST /api/jd/import 导入，boss-jobs schema v1.0 归一化后的子集）
 */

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
    const low = String(name).toLowerCase();
    const found = d.skills.find((s) => String(s.name).toLowerCase() === low);
    if (found) return found.id;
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
