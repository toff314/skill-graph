/**
 * 服务端采集：用每个人自己填的 MCP 地址（creds.tengyunMcpUrl / wikiMcpUrl）
 * 自动抓工时系统（工时/任务/项目）和 wiki（文章） → 写入本人的档案摘要 + 技能证据（pending）。
 */
import { openMcp } from "./mcp.js";
import { KEYWORD_HINTS, callLlm, parseJsonLoose } from "./ai.js";
import { extractResumeKeywords } from "./resume.js";
import { recalcPerson } from "./xp.js";
import { categoryOfKeyword, ensureCategory } from "./jd.js";
import { findSkillByName } from "./standards.js";
import { findSimilarSkill, rememberAlias } from "./skillgrep.js";
import { openQaxPage, qaxbrowserPath } from "./qaxbrowser.js";

function arr(x) {
  if (Array.isArray(x)) return x;
  if (x && Array.isArray(x.data)) return x.data;
  if (x && Array.isArray(x.items)) return x.items;
  if (x && Array.isArray(x.list)) return x.list;
  if (x && Array.isArray(x.records)) return x.records;
  return [];
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 工时系统：近 90 天工时 + 最近任务 + 项目列表 */
export async function collectTengyun(mcpUrl) {
  const mcp = await openMcp(mcpUrl);
  try {
    const to = new Date();
    const from = new Date(Date.now() - 89 * 86400000);
    const worklogs = arr(await mcp.callTool("get_work_log_query", { fromDate: fmtDate(from), toDate: fmtDate(to) }));
    const tasks = arr(await mcp.callTool("get_tasks_recently_used", {}));
    const projects = arr(await mcp.callTool("get_project_list_v2", { filter: "all", pageSize: 20, page: 1 }));
    return { worklogs, tasks, projects };
  } finally {
    await mcp.close();
  }
}

/** 把配置的 GitLab 站点地址规范成 API Base（去尾斜杠，自动补 /api/v4）；没配返回空串 */
export function gitlabApiBase(raw) {
  const u = String(raw || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  return /\/api\/v4$/.test(u) ? u : `${u}/api/v4`;
}

/** GitLab（个人 PRIVATE-TOKEN）：我的事件 → push 次数 / 项目 / 最近 commit；baseUrl 来自「系统 → 插件 → Git」配置 */
export async function collectGitlab(token, baseUrl) {
  const base = gitlabApiBase(baseUrl || process.env.GITLAB_BASE_URL);
  if (!base) throw new Error("未配置 GitLab 地址：请在「系统 → 插件 → Git」里配置后重试");
  const headers = { "PRIVATE-TOKEN": token };
  const meResp = await fetch(`${base}/user`, { headers, signal: AbortSignal.timeout(20000) });
  if (!meResp.ok) throw new Error(`GitLab /user HTTP ${meResp.status}`);
  const me = await meResp.json();
  const since = `${new Date().getFullYear()}-01-01`;
  const evResp = await fetch(`${base}/users/${me.id}/events?after=${since}&per_page=100`, { headers, signal: AbortSignal.timeout(30000) });
  if (!evResp.ok) throw new Error(`GitLab events HTTP ${evResp.status}`);
  const events = await evResp.json();
  const list = Array.isArray(events) ? events : [];
  const pushes = list.filter((e) => e.action_name === "pushed to" || e.action_name === "pushed new");
  const commits = pushes.map((e) => e.push_data && e.push_data.commit_title).filter(Boolean);
  const byProject = {};
  for (const e of pushes) byProject[e.target_title] = (byProject[e.target_title] || 0) + 1;
  const projects = Object.entries(byProject).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
  return { user: me.username || me.name || "", since, events: list.length, pushes: pushes.length, projects, commits: commits.slice(0, 30) };
}

/** Jira（MCP）：指派给我的 issue（jira_search） */
export async function collectJira(mcpUrl) {
  const mcp = await openMcp(mcpUrl);
  try {
    const res = await mcp.callTool("jira_search", {
      jql: "assignee = currentUser() ORDER BY updated DESC",
      limit: 50,
      fields: "summary,status,updated,issuetype,project",
    });
    const issues = Array.isArray(res) ? res : (res && res.issues) || [];
    const total = res && typeof res.total === "number" ? res.total : issues.length;
    return { total, issues };
  } finally {
    await mcp.close();
  }
}

/**
 * 绩效（jixiao）：个人 authorization 头 + 全局 baseUrl（系统 → 插件 → 绩效系统）。
 * 接口取自 jixiao.qianxin-inc.cn 拓包：考核期 → 我的考核 → 指标明细 → 上级指标 → 团队成员。
 */
const JIXIAO_APPID = "889ca1b6-803a-4140-b5ab-ebf927f37a5f";

export function jixiaoApiBase(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

export async function collectJixiao(token, baseUrl) {
  const base = jixiaoApiBase(baseUrl);
  if (!base) throw new Error("未配置绩效系统地址：请在「系统 → 插件 → 绩效系统」里配置后重试");
  const headers = { authorization: token, appid: JIXIAO_APPID };
  const get = async (p) => {
    const r = await fetch(`${base}/api/performance${p}`, { headers, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`绩效系统 ${p.split("?")[0]} HTTP ${r.status}`);
    const j = await r.json();
    if (j && j.code != null && String(j.code) !== "0") throw new Error(`绩效系统返回错误：${j.message || j.code}`);
    return j && j.data !== undefined ? j.data : j;
  };
  return jixiaoFromGet(get);
}

/**
 * 用奇安信可信浏览器（无头 + CDP）在页面里 fetch 绩效接口：
 * 公司零信任（TrustAgent）只放行可信浏览器，服务端 node 直连会被拒（弹「请使用可信浏览器访问」）。
 */
export async function collectJixiaoViaBrowser(token, baseUrl, { timeoutMs = 25000, openPage = openQaxPage } = {}) {
  const base = jixiaoApiBase(baseUrl);
  if (!base) throw new Error("未配置绩效系统地址：请在「系统 → 插件 → 绩效系统」里配置后重试");
  const page = await openPage(`${base}/`, { timeoutMs });
  try {
    const get = async (p) => {
      const url = `${base}/api/performance${p}`;
      const expr = `(async () => {
        const r = await fetch(${JSON.stringify(url)}, { headers: { authorization: ${JSON.stringify(token)}, appid: ${JSON.stringify(JIXIAO_APPID)} } });
        return JSON.stringify({ status: r.status, text: await r.text() });
      })()`;
      const raw = await page.evaluate(expr);
      const res = JSON.parse(raw);
      if (res.status < 200 || res.status >= 300) throw new Error(`绩效系统 ${p.split("?")[0]} HTTP ${res.status}`);
      let j = null;
      try {
        j = JSON.parse(res.text);
      } catch {
        /* 非 JSON → 当作错误 */
      }
      if (j && j.code != null && String(j.code) !== "0") throw new Error(`绩效系统返回错误：${j.message || j.code}`);
      return j && j.data !== undefined ? j.data : j;
    };
    return await jixiaoFromGet(get);
  } finally {
    page.close();
  }
}

/** 绩效取数逻辑：用传入的 get(path) 拉考核期 → 我的考核 → 指标 → 上级 → 团队（直连 / 可信浏览器两种通道共用） */
export async function jixiaoFromGet(get) {
  // 1) 当前考核期（制定指标中/进行中），没有就取「我参与的考核期」第一条
  let period = null;
  const list = await get("/person/my-review-periods?status=MakingIndicators,Ongoing");
  if (Array.isArray(list) && list.length) period = list[0];
  else {
    const mine = await get("/my-review-periods?status=Ongoing,MakingIndicators,Finish&limit=20&offset=0");
    period = (mine && mine.items && mine.items[0]) || null;
  }
  if (!period) throw new Error("绩效系统没有找到考核期");

  // 2) 我的考核参与者（单位 / 上级 / encodeId）
  const part = await get(`/person/my-review-participant?period=${period.id}`);
  const sold = (part && part.sold) || {};

  // 3) 我的指标明细（工作结果 + 过程管理）
  const detail = sold.encodeId ? await get(`/person/my-solid-participant-detail?reviewId=${encodeURIComponent(sold.encodeId)}`) : {};
  const myIndicators = [...((detail && detail.workResult) || []), ...((detail && detail.processManagement) || [])].map((x) => ({
    title: String(x.title || "").trim(),
    content: String(x.content || "").trim().slice(0, 500),
    proportion: x.proportion,
  }));

  // 4) 上级指标（有 superId 才拉；失败不影响我自己的绩效）
  let superior = { name: sold.superiorName || "", mail: sold.superiorMail || "" };
  let superiorIndicators = [];
  if (sold.encodeSuperiorId) {
    try {
      const sup = await get(`/person/my-super-indicator?period=${period.id}&superId=${encodeURIComponent(sold.encodeSuperiorId)}`);
      superiorIndicators = ((sup && sup.superIndicators) || []).map((x) => ({
        title: String(x.title || "").trim(),
        content: String(x.content || "").trim().slice(0, 300),
        proportion: x.proportion,
      }));
      if (sup && sup.staff && sup.staff.name) superior = { name: sup.staff.name, mail: sup.staff.mail || superior.mail };
    } catch {
      /* 上级指标可选 */
    }
  }

  // 5) 团队成员数（可选）
  let teamTotal = 0;
  try {
    const team = await get(`/person/my-team-member?period=${period.id}&page=1&limit=20`);
    teamTotal = Number((team && team.total) || 0);
  } catch {
    /* 团队成员可选 */
  }

  return {
    period: period.id,
    periodName: period.name || "",
    status: sold.status || period.status || "",
    statusLabel: sold.statusLabel || "",
    name: (part && part.name) || sold.staffName || "",
    unit: sold.unitFullName || sold.unitName || "",
    superior,
    myIndicators,
    superiorIndicators,
    teamTotal,
  };
}

/** Wiki：我创建的文章（CQL creator = currentUser()） */
export async function collectWiki(mcpUrl) {
  const mcp = await openMcp(mcpUrl);
  try {
    const res = await mcp.callTool("confluence_search", {
      query: "creator = currentUser() AND type = page ORDER BY lastModified DESC",
      limit: 50,
    });
    const pages = arr(res).map((p) => ({
      id: p && p.id ? String(p.id) : "",
      title: (p && p.title) || "",
      url: (p && p.url) || "",
      space: (p && p.space && p.space.key) || "",
      content: (p && p.content && p.content.value ? String(p.content.value) : "").slice(0, 2000),
    }));
    return { pages };
  } finally {
    await mcp.close();
  }
}

function addEv(person, sid, ev) {
  if (!person.skills[sid]) person.skills[sid] = { level: 2, status: "pending", ev: [] };
  const list = person.skills[sid].ev || (person.skills[sid].ev = []);
  if (!list.some((e) => e.t === ev.t && e.text === ev.text)) list.push(ev);
}

/** 关键词（JD_SKILL_KEYWORDS）→ 词典里没有就建技能（SK##）+ 写证据 */
function autoKeywordSkills(d, person, text, tag, day, covered) {
  const kws = extractResumeKeywords(text);
  const added = [];
  for (const kw of kws) {
    const low = String(kw).toLowerCase();
    if (covered.has(low)) continue;
    let sk = findSkillByName(d.skills, kw);
    if (!sk) {
      const sim = findSimilarSkill(d, kw); // sgrep 语义 + 关键词混合搜相似
      if (sim) {
        rememberAlias(sim.skill, kw);
        sk = sim.skill;
      }
    }
    if (!sk) {
      let n = d.skills.length + 1;
      while (d.skills.some((s) => s.id === `SK${String(n).padStart(2, "0")}`)) n++;
      const cat = categoryOfKeyword(kw);
      ensureCategory(d, cat);
      sk = {
        id: `SK${String(n).padStart(2, "0")}`,
        name: kw,
        cat,
        def: `${kw}（从 ${tag} 数据提取，待 COE 补充定义与 L1–L5）`,
        src: [tag],
        verified: false,
      };
      d.skills.push(sk);
    }
    if (added.length >= 12) break;
    added.push(sk.id);
    addEv(person, sk.id, { t: tag, d: day, text: `${tag}关键词：${kw}` });
    covered.add(low);
  }
  return added;
}

/** 文本 → 命中技能（名称 + KEYWORD_HINTS） */
function matchSkills(d, text) {
  const low = String(text || "").toLowerCase();
  const out = [];
  for (const sk of d.skills || []) {
    if (!sk || !sk.id || !sk.name) continue;
    const words = [sk.name, ...(KEYWORD_HINTS[sk.id] || [])].filter(Boolean);
    const hits = words.filter((w) => low.includes(String(w).toLowerCase()));
    if (hits.length) out.push({ sid: sk.id, hits });
  }
  return out;
}

/** 把采集结果写入个人档案：摘要 + 技能证据 */
export function applyCollected(d, person, { tengyun, wiki, gitlab, jira, jixiao }) {
  const day = today();
  const out = {};

  if (tengyun) {
    const { worklogs = [], tasks = [], projects = [] } = tengyun;
    const totalHours = Math.round(worklogs.reduce((s, w) => s + (Number(w.hours) || 0), 0) * 10) / 10;
    const byPrj = {};
    for (const w of worklogs) {
      const n = w.projectName || w.project;
      if (n) byPrj[n] = (byPrj[n] || 0) + (Number(w.hours) || 0);
    }
    const topProjects = Object.entries(byPrj)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, hours]) => ({ name, hours: Math.round(hours * 10) / 10 }));

    const text = [
      ...worklogs.map((w) => `${w.content || ""} ${w.projectName || ""}`),
      ...tasks.map((t) => (t && (t.title || t.name)) || ""),
      ...projects.map((p) => (p && (p.name || p.projectName)) || ""),
    ].join("\n");
    const matches = matchSkills(d, text);
    const covered = new Set();
    for (const m of matches) {
      for (const h of m.hits) covered.add(String(h).toLowerCase());
      addEv(person, m.sid, { t: "工时系统", d: day, text: `工时/项目命中：${m.hits.join("、")}` });
    }
    const addKw = autoKeywordSkills(d, person, text, "工时系统", day, covered);
    person.tengyun = { at: new Date().toISOString(), worklogs: worklogs.length, hours: totalHours, tasks: tasks.length, projects: projects.length, topProjects };
    out.tengyun = { worklogs: worklogs.length, hours: totalHours, projects: projects.length, matched: matches.length, newSkills: addKw.length };
  }

  if (wiki) {
    const pages = wiki.pages || [];
    const text = pages.map((p) => `${p.title} ${p.content || ""}`).join("\n");
    const matches = matchSkills(d, text);
    const covered = new Set();
    for (const m of matches) {
      for (const h of m.hits) covered.add(String(h).toLowerCase());
      const page = pages.find((p) => {
        const low = `${p.title} ${p.content || ""}`.toLowerCase();
        return m.hits.some((h) => low.includes(String(h).toLowerCase()));
      });
      addEv(person, m.sid, { t: "Wiki", d: day, text: `文章《${(page && page.title) || "—"}》命中：${m.hits.join("、")}` });
    }
    const addKw = autoKeywordSkills(d, person, text, "Wiki", day, covered);
    person.wiki = { at: new Date().toISOString(), pages: pages.length, top: pages.slice(0, 5).map((p) => p.title) };
    out.wiki = { pages: pages.length, matched: matches.length, newSkills: addKw.length };
  }

  if (gitlab) {
    const txt = [...(gitlab.commits || []), ...(gitlab.projects || []).map((p) => p.name)].join("\n");
    const matches = matchSkills(d, txt);
    const covered = new Set();
    for (const m of matches) {
      for (const h of m.hits) covered.add(String(h).toLowerCase());
      addEv(person, m.sid, { t: "GitLab", d: day, text: `GitLab 提交命中：${m.hits.join("、")}` });
    }
    const addKw = autoKeywordSkills(d, person, txt, "GitLab", day, covered);
    person.gitlab = {
      at: new Date().toISOString(),
      user: gitlab.user,
      since: gitlab.since,
      events: gitlab.events,
      pushes: gitlab.pushes,
      projects: gitlab.projects,
    };
    out.gitlab = { pushes: gitlab.pushes, projects: gitlab.projects.length, matched: matches.length };
  }

  if (jira) {
    const issues = jira.issues || [];
    const txt = issues.map((x) => `${(x && x.summary) || ""}`).join("\n");
    const matches = matchSkills(d, txt);
    const covered = new Set();
    for (const m of matches) {
      for (const h of m.hits) covered.add(String(h).toLowerCase());
      const it = issues.find((x) => String((x && x.summary) || "").toLowerCase().includes(String(m.hits[0]).toLowerCase())) || issues[0] || {};
      addEv(person, m.sid, { t: "Jira", d: day, text: `Jira ${it.key || ""}：${String(it.summary || "").slice(0, 60)}` });
    }
    const addKw = autoKeywordSkills(d, person, txt, "Jira", day, covered);
    person.jira = {
      at: new Date().toISOString(),
      total: jira.total,
      top: issues.slice(0, 5).map((x) => ({ key: x.key, summary: x.summary, status: x.status && (x.status.name || x.status) })),
    };
    out.jira = { total: jira.total, matched: matches.length };
  }

  if (jixiao) {
    const inds = jixiao.myIndicators || [];
    const txt = [...inds.map((x) => `${x.title} ${x.content || ""}`), ...(jixiao.superiorIndicators || []).map((x) => x.title), jixiao.periodName || ""].join("\n");
    const matches = matchSkills(d, txt);
    const covered = new Set();
    for (const m of matches) {
      for (const h of m.hits) covered.add(String(h).toLowerCase());
      const ind = inds.find((x) => `${x.title} ${x.content || ""}`.toLowerCase().includes(String(m.hits[0]).toLowerCase()));
      addEv(person, m.sid, { t: "绩效", d: day, text: `绩效指标命中：${m.hits.join("、")}${ind ? `（${String(ind.title || "").slice(0, 40)}）` : ""}` });
    }
    const addKw = autoKeywordSkills(d, person, txt, "绩效", day, covered);
    const mapInd = (list) =>
      (Array.isArray(list) ? list : [])
        .map((x) => ({
          title: String((x && x.title) || "").trim().slice(0, 120),
          content: String((x && x.content) || "").trim().slice(0, 500),
          proportion: Number(x && x.proportion) || 0,
        }))
        .filter((x) => x.title || x.content);
    person.jixiao = {
      at: new Date().toISOString(),
      period: jixiao.period,
      periodName: jixiao.periodName,
      status: jixiao.status,
      statusLabel: jixiao.statusLabel || "",
      unit: jixiao.unit,
      superior: (jixiao.superior && jixiao.superior.name) || "",
      indicators: inds.slice(0, 10).map((x) => ({ title: String(x.title || "").slice(0, 80), proportion: x.proportion })),
      // 完整指标（含内容与权重）——绩效闭环页直接用
      myIndicators: mapInd(jixiao.myIndicators),
      superiorIndicators: mapInd(jixiao.superiorIndicators),
      superiorCount: (jixiao.superiorIndicators || []).length,
      teamTotal: jixiao.teamTotal || 0,
    };
    out.jixiao = { period: jixiao.period, periodName: jixiao.periodName, indicators: inds.length, matched: matches.length, newSkills: addKw.length };
  }

  recalcPerson(person, { source: "collect" }); // 技能分随采集结果重算
  return out;
}


// ---------------- 采集数据 AI 分析（同简历思路：详细证据 + 等级） ----------------

function compact(s, n) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
}

export function buildCollectedPrompt({ tengyun, wiki, gitlab, jira, jixiao } = {}, { skills = [] } = {}) {
  const dict = (skills || []).map((s) => `${s.id} | ${s.name}`).slice(0, 120).join("；");
  const parts = [];
  if (tengyun) {
    const wl = tengyun.worklogs || [];
    const ws = wl
      .slice(0, 20)
      .map((w) => `${w.date || w.startTime || ""} ${w.hours || ""}h ${compact(w.projectName || w.project, 24)}: ${compact(w.content, 50)}`)
      .join("\n");
    const projects = (tengyun.projects || []).map((p) => compact(p && (p.name || p.projectName), 40)).filter(Boolean).slice(0, 15);
    parts.push(`【工时】共 ${wl.length} 条，合计约 ${Math.round(wl.reduce((s, w) => s + (Number(w.hours) || 0), 0))}h；项目：${projects.join("、") || "—"}；样例：\n${ws}`);
  }
  if (wiki) {
    const pages = wiki.pages || [];
    parts.push(`【Wiki 文章】共 ${pages.length} 篇；样例：\n${pages.slice(0, 14).map((p) => `《${compact(p.title, 36)}》${compact(p.content, 60)}`).join("\n")}`);
  }
  if (gitlab) {
    parts.push(`【GitLab】共 ${gitlab.pushes || 0} 次 push；项目：${(gitlab.projects || []).map((p) => `${p.name}×${p.count}`).join("、") || "—"}；提交：\n${(gitlab.commits || []).slice(0, 30).map((c) => compact(c, 60)).join("\n")}`);
  }
  if (jira) {
    const items = jira.issues || jira.top || [];
    parts.push(`【Jira】共 ${jira.total || items.length} 个 issue；样例：\n${items.slice(0, 25).map((i) => `${i.key || ""} ${compact(i.summary, 60)}`).join("\n")}`);
  }
  if (jixiao) {
    const inds = jixiao.myIndicators || [];
    parts.push(
      `【绩效】${compact(jixiao.periodName || jixiao.period, 40)}（${compact(jixiao.status, 20)}）${jixiao.unit ? "｜" + compact(jixiao.unit, 60) : ""}；我的指标 ${inds.length} 条：\n${inds.slice(0, 12).map((x) => `${compact(x.title, 40)}｜${compact(x.content, 80)}`).join("\n")}`
    );
  }
  return `你是企业人力资源技能分析助手。下面是某位员工通过数据采集得到的真实工作数据（工时 / Wiki 文章 / GitLab 提交 / Jira issue / 绩效指标）。请据此为该员工的技能档案补充**详细证据**并评估等级。

技能词典（id | 名称）：
${dict}

只输出 JSON，不要解释。固定结构：
{"summary":"2-3 句数据画像（工时多少 h、文章多少篇、提交多少、issue 多少，集中在哪些技能）",
 "skills":[{"id":"SK03","level":4,"evidence":[{"t":"工时系统","text":"…"},{"t":"Wiki","text":"…"},{"t":"GitLab","text":"…"},{"t":"Jira","text":"…"}]}]}

要求：
1. 只选数据里真正有依据的技能（8-20 个），按重要度排序；id 用词典里的 id（词典没有的填技能名）。
2. evidence 每条要具体：引用具体的工时内容/项目名、文章标题、提交信息、issue KEY、绩效指标标题，不要写「命中：XX」这种泛泛文字；每条 ≤60 字。
3. level 1-5：按数据量级与深度（主导/长期/大量 → L4-L5；持续参与 → L3；少量 → L1-L2）。
4. 每个技能按来源（t = 工时系统 / Wiki / GitLab / Jira / 绩效）分别给证据，最多 6 条。
5. 不要编造数据里没有的内容。

=== 数据 ===
${parts.join("\n\n")}`;
}

/** 校验采集 AI 分析结果：{summary, skills:[{id, level, evidence:[{t, text}]}]} */
export function sanitizeCollectedAnalysis(parsed) {
  const list = parsed && Array.isArray(parsed.skills) ? parsed.skills : [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.id || raw.skill || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const lv = Number(raw.level);
    const level = Number.isFinite(lv) && lv > 0 ? Math.max(1, Math.min(5, Math.round(lv))) : 0;
    const evidence = (Array.isArray(raw.evidence) ? raw.evidence : [])
      .map((e) => ({ t: String((e && e.t) || "").trim().slice(0, 12), text: String((e && e.text) || "").trim().slice(0, 160) }))
      .filter((e) => e.t && e.text)
      .slice(0, 6);
    if (!evidence.length) continue;
    out.push({ id, level, evidence });
    if (out.length >= 25) break;
  }
  return out;
}

/** LLM 分析采集数据（失败/未配 → 返回空 skills，调用方保留规则结果） */
export async function analyzeCollectedWithLlm(collected, { skills = [], llm } = {}) {
  try {
    const res = await callLlm(llm, buildCollectedPrompt(collected, { skills }), { maxTokens: 16000, timeoutMs: 180000 }); // k2.x 思考也占 max_tokens
    if (!res || !res.text) return { mode: "rule", skills: [], summary: "", error: "LLM 无文本返回（max_tokens 可能被 thinking 用尽）" };
    const parsed = parseJsonLoose(res.text);
    const list = sanitizeCollectedAnalysis(parsed);
    if (!list.length) throw new Error("LLM 返回格式不符合要求");
    return { mode: "llm", model: res.model, skills: list, summary: String((parsed && parsed.summary) || "").trim().slice(0, 300) };
  } catch (e) {
    return { mode: "rule", skills: [], summary: "", error: String(e && e.message ? e.message : e) };
  }
}

/** 把采集 AI 分析写入个人档案：追加详细证据 + collectLevel（参与过程分基准） */
export function applyCollectedAnalysis(d, person, analysis) {
  const day = today();
  let added = 0;
  const matched = [];
  for (const sk of analysis.skills || []) {
    const key = String(sk.id || "").trim();
    if (!key) continue;
    const skill =
      (d.skills || []).find((s) => s.id === key) ||
      (d.skills || []).find((s) => String(s.name).toLowerCase() === key.toLowerCase());
    if (!skill) continue;
    person.skills = person.skills || {};
    const entry = person.skills[skill.id] || (person.skills[skill.id] = { level: 1, status: "pending", ev: [] });
    if (sk.level > 0) entry.collectLevel = Math.max(Number(entry.collectLevel) || 0, sk.level);
    entry.ev = entry.ev || [];
    for (const e of sk.evidence || []) {
      if (!entry.ev.some((x) => x.t === e.t && x.text === e.text)) {
        entry.ev.push({ t: e.t, d: day, text: e.text });
        added++;
      }
    }
    matched.push(skill.id);
  }
  recalcPerson(person, { source: "collect" });
  return { skills: matched, added };
}

/** 按个人 creds 里的 MCP 地址自动采集（没配就跳过）；单个失败不影响另一个 */
export async function collectForPerson(d, person) {
  const creds = person.creds || {};
  const result = {};
  if (!creds.tengyunMcpUrl && !creds.wikiMcpUrl && !creds.gitToken && !creds.jiraMcpUrl && !creds.jixiaoToken) return null;

  let tengyun = null;
  let wiki = null;
  let gitlab = null;
  let jira = null;
  let jixiao = null;
  if (creds.tengyunMcpUrl) {
    try {
      tengyun = await collectTengyun(creds.tengyunMcpUrl);
    } catch (e) {
      result.tengyun = { error: String(e.message || e) };
    }
  }
  if (creds.wikiMcpUrl) {
    try {
      wiki = await collectWiki(creds.wikiMcpUrl);
    } catch (e) {
      result.wiki = { error: String(e.message || e) };
    }
  }
  if (creds.gitToken) {
    try {
      gitlab = await collectGitlab(creds.gitToken, ((d.pluginConfig || {}).git || {}).baseUrl);
    } catch (e) {
      result.gitlab = { error: String(e.message || e) };
    }
  }
  if (creds.jiraMcpUrl) {
    try {
      jira = await collectJira(creds.jiraMcpUrl);
    } catch (e) {
      result.jira = { error: String(e.message || e) };
    }
  }
  if (creds.jixiaoToken) {
    try {
      const jxBase = ((d.pluginConfig || {}).jixiao || {}).baseUrl;
      // 零信任（TrustAgent）只放行「奇安信可信浏览器」：装了可信浏览器就走无头 CDP 通道，否则服务端直连
      jixiao = qaxbrowserPath() ? await collectJixiaoViaBrowser(creds.jixiaoToken, jxBase) : await collectJixiao(creds.jixiaoToken, jxBase);
    } catch (e) {
      result.jixiao = { error: String(e.message || e) };
    }
  }
  if (tengyun || wiki || gitlab || jira || jixiao) {
    const collected = { tengyun, wiki, gitlab, jira, jixiao };
    const out = applyCollected(d, person, collected);
    Object.assign(result, out);
    // AI 详细分析（同简历思路：具体证据 + 等级）；失败保留规则结果
    try {
      const an = await analyzeCollectedWithLlm(collected, { skills: d.skills, llm: d.llm });
      if (an && an.skills && an.skills.length) {
        const r = applyCollectedAnalysis(d, person, an);
        if (an.summary) {
          person.collect = { ...(person.collect || {}), summary: an.summary, summaryAt: new Date().toISOString(), model: an.model || "" };
        }
        result.collectAi = { mode: an.mode, model: an.model, skills: r.skills.length, added: r.added };
      } else if (an && an.error) {
        result.collectAi = { mode: "rule", error: an.error };
      }
    } catch (e) {
      result.collectAi = { mode: "rule", error: String(e.message || e) };
    }
    for (const k of ["tengyun", "wiki", "gitlab", "jira", "jixiao"]) {
      if (!result[k]) result[k] = null;
    }
  }
  return result;
}
