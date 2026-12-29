/**
 * 服务端采集：用每个人自己填的 MCP 地址（creds.tengyunMcpUrl / wikiMcpUrl）
 * 自动抓工时系统（工时/任务/项目）和 wiki（文章） → 写入本人的档案摘要 + 技能证据（pending）。
 */
import { openMcp } from "./mcp.js";
import { KEYWORD_HINTS } from "./ai.js";
import { extractResumeKeywords } from "./resume.js";
import { recalcPerson } from "./xp.js";
import { categoryOfKeyword, ensureCategory } from "./jd.js";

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

/** GitLab（个人 PRIVATE-TOKEN）：我的事件 → push 次数 / 项目 / 最近 commit */
export async function collectGitlab(token) {
  const base = process.env.GITLAB_BASE_URL || "https://git.example.com/api/v4";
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
    let sk = d.skills.find((s) => String(s.name).toLowerCase() === low);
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
export function applyCollected(d, person, { tengyun, wiki, gitlab, jira }) {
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

  recalcPerson(person, { source: "collect" }); // 技能分随采集结果重算
  return out;
}

/** 按个人 creds 里的 MCP 地址自动采集（没配就跳过）；单个失败不影响另一个 */
export async function collectForPerson(d, person) {
  const creds = person.creds || {};
  const result = {};
  if (!creds.tengyunMcpUrl && !creds.wikiMcpUrl && !creds.gitToken && !creds.jiraMcpUrl) return null;

  let tengyun = null;
  let wiki = null;
  let gitlab = null;
  let jira = null;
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
      gitlab = await collectGitlab(creds.gitToken);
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
  if (tengyun || wiki || gitlab || jira) {
    const out = applyCollected(d, person, { tengyun, wiki, gitlab, jira });
    Object.assign(result, out);
    for (const k of ["tengyun", "wiki", "gitlab", "jira"]) {
      if (!result[k]) result[k] = null;
    }
  }
  return result;
}
