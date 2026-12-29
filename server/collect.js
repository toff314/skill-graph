/**
 * 服务端采集：用每个人自己填的 MCP 地址（creds.tengyunMcpUrl / wikiMcpUrl）
 * 自动抓工时系统（工时/任务/项目）和 wiki（文章） → 写入本人的档案摘要 + 技能证据（pending）。
 */
import { openMcp } from "./mcp.js";
import { KEYWORD_HINTS } from "./ai.js";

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
export function applyCollected(d, person, { tengyun, wiki }) {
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
    for (const m of matches) {
      addEv(person, m.sid, { t: "工时系统", d: day, text: `工时/项目命中：${m.hits.join("、")}` });
    }
    person.tengyun = { at: new Date().toISOString(), worklogs: worklogs.length, hours: totalHours, tasks: tasks.length, projects: projects.length, topProjects };
    out.tengyun = { worklogs: worklogs.length, hours: totalHours, projects: projects.length, matched: matches.length };
  }

  if (wiki) {
    const pages = wiki.pages || [];
    const text = pages.map((p) => `${p.title} ${p.content || ""}`).join("\n");
    const matches = matchSkills(d, text);
    for (const m of matches) {
      const page = pages.find((p) => {
        const low = `${p.title} ${p.content || ""}`.toLowerCase();
        return m.hits.some((h) => low.includes(String(h).toLowerCase()));
      });
      addEv(person, m.sid, { t: "Wiki", d: day, text: `文章《${(page && page.title) || "—"}》命中：${m.hits.join("、")}` });
    }
    person.wiki = { at: new Date().toISOString(), pages: pages.length, top: pages.slice(0, 5).map((p) => p.title) };
    out.wiki = { pages: pages.length, matched: matches.length };
  }

  return out;
}

/** 按个人 creds 里的 MCP 地址自动采集（没配就跳过）；单个失败不影响另一个 */
export async function collectForPerson(d, person) {
  const creds = person.creds || {};
  const result = {};
  if (!creds.tengyunMcpUrl && !creds.wikiMcpUrl) return null;

  let tengyun = null;
  let wiki = null;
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
  if (tengyun || wiki) {
    const out = applyCollected(d, person, { tengyun, wiki });
    Object.assign(result, out);
    for (const k of ["tengyun", "wiki"]) {
      if (!result[k]) result[k] = null;
    }
  }
  return result;
}
