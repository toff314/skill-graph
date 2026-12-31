/**
 * O*NET 31.1 离线数据库读取层（server/data/onet/*.csv）。
 * 免费数据（CC BY 4.0），无需 API Key；首次使用时懒加载并缓存。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ONET_DIR = path.join(__dirname, "data", "onet");

const RIASEC = {
  Realistic: "R",
  Investigative: "I",
  Artistic: "A",
  Social: "S",
  Enterprising: "E",
  Conventional: "C",
};

/** 最小 CSV 解析：支持引号、引号内逗号/换行、转义引号 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readCsv(file) {
  const p = path.join(ONET_DIR, file);
  if (!fs.existsSync(p)) return [];
  const rows = parseCsv(fs.readFileSync(p, "utf8"));
  if (!rows.length) return [];
  const header = rows[0];
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length !== header.length) continue;
    const o = {};
    for (let j = 0; j < header.length; j++) o[header[j]] = r[j];
    out.push(o);
  }
  return out;
}

let cache = null;

function topItems(map, n) {
  return [...map.values()].sort((a, b) => b.importance - a.importance || b.level - a.level).slice(0, n);
}

export function getOnet() {
  if (cache) return cache;

  const occupations = new Map();
  for (const r of readCsv("occupation_data.csv")) {
    occupations.set(r["O*NET-SOC Code"], {
      code: r["O*NET-SOC Code"],
      title: r["Title"],
      description: r["Description"] || "",
    });
  }

  // 技能（essential + transferable），按 Element Name 合并 Importance / Level
  const skills = new Map();
  const addRating = (rows, target) => {
    for (const r of rows) {
      const code = r["O*NET-SOC Code"];
      const name = r["Element Name"];
      if (!code || !name) continue;
      let m = target.get(code);
      if (!m) {
        m = new Map();
        target.set(code, m);
      }
      let item = m.get(name) || { name, importance: 0, level: 0 };
      const val = Number(r["Data Value"]) || 0;
      if (r["Scale Name"] === "Importance") item.importance = val;
      else if (r["Scale Name"] === "Level") item.level = val;
      m.set(name, item);
    }
  };
  addRating(readCsv("essential_skills.csv"), skills);
  addRating(readCsv("transferable_skills.csv"), skills);

  const knowledge = new Map();
  addRating(readCsv("knowledge.csv"), knowledge);

  // 技术/软件技能
  const tech = new Map();
  for (const r of readCsv("software_skills.csv")) {
    const code = r["O*NET-SOC Code"];
    if (!code) continue;
    let list = tech.get(code);
    if (!list) {
      list = [];
      tech.set(code, list);
    }
    list.push({
      name: r["Workplace Example"],
      cat: r["Element Name"],
      hot: r["Hot Technology"] === "Y",
      demand: r["In Demand"] === "Y",
    });
  }

  // 任务
  const tasks = new Map();
  for (const r of readCsv("task_statements.csv")) {
    const code = r["O*NET-SOC Code"];
    if (!code) continue;
    let list = tasks.get(code);
    if (!list) {
      list = [];
      tasks.set(code, list);
    }
    list.push({ task: r["Task"], type: r["Task Type"] || "" });
  }

  // 职业兴趣（RIASEC）
  const interests = new Map();
  for (const r of readCsv("career_interest_types.csv")) {
    if (r["Scale ID"] !== "OI") continue;
    const code = r["O*NET-SOC Code"];
    const letter = RIASEC[r["Element Name"]];
    if (!code || !letter) continue;
    let m = interests.get(code);
    if (!m) {
      m = {};
      interests.set(code, m);
    }
    m[letter] = Number(r["Data Value"]) || 0;
  }

  cache = { occupations, skills, knowledge, tech, tasks, interests };
  return cache;
}

export function onetStats() {
  const o = getOnet();
  return {
    occupations: o.occupations.size,
    skills: o.skills.size,
    knowledge: o.knowledge.size,
    tech: o.tech.size,
    tasks: o.tasks.size,
    interests: o.interests.size,
  };
}

export function onetOccupation(code) {
  const o = getOnet();
  const base = o.occupations.get(code);
  if (!base) return null;
  const sk = o.skills.get(code) || new Map();
  const kn = o.knowledge.get(code) || new Map();
  return {
    ...base,
    skills: topItems(sk, 15),
    knowledge: topItems(kn, 12),
    tech: (o.tech.get(code) || []).slice(0, 40),
    tasks: (o.tasks.get(code) || []).slice(0, 15),
    interests: o.interests.get(code) || null,
  };
}

export function onetSearch(keyword, limit = 20) {
  const o = getOnet();
  const low = String(keyword || "").trim().toLowerCase();
  if (!low) return [];
  const hits = [];
  for (const occ of o.occupations.values()) {
    const t = occ.title.toLowerCase();
    const d = (occ.description || "").toLowerCase();
    let score = 0;
    if (t === low) score += 10;
    if (t.includes(low)) score += 5;
    if (d.includes(low)) score += 1;
    if (score) hits.push({ code: occ.code, title: occ.title, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** 把 SOC 的 RIASEC 分数转成 O*NET 官方兴趣代码（前三字母） */
export function onetInterestCode(code) {
  const it = getOnet().interests.get(code);
  if (!it) return null;
  const letters = Object.entries(it)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k)
    .join("");
  return { scores: it, code: letters };
}

/**
 * 在某个 SOC 的 Skills / Knowledge / Technology 中按关键词找要素。
 * terms 可以是英文关键词列表（如 ["Critical Thinking", "Computers"]）。
 */
export function onetMatchElements(code, terms, { perType = 5 } = {}) {
  const o = getOnet();
  const list = (terms || []).map((x) => String(x).toLowerCase()).filter(Boolean);
  if (!list.length) return { skills: [], knowledge: [], tech: [] };
  const match = (arr) => arr.filter((x) => list.some((t) => String(x.name || x).toLowerCase().includes(t)));
  const sk = topItems(o.skills.get(code) || new Map(), 50);
  const kn = topItems(o.knowledge.get(code) || new Map(), 50);
  const tech = (o.tech.get(code) || []).filter((x) => list.some((t) => x.name.toLowerCase().includes(t)));
  return {
    skills: match(sk).slice(0, perType).map((x) => x.name),
    knowledge: match(kn).slice(0, perType).map((x) => x.name),
    tech: tech.slice(0, perType).map((x) => x.name),
  };
}

/** 生成「O*NET 引用」条目（写入技能词典 refs） */
export function onetRef(code, parts = {}) {
  const occ = getOnet().occupations.get(code);
  if (!occ) return null;
  const secs = [];
  const label = { skills: "Skills", knowledge: "Knowledge", tech: "Technology Skills", tasks: "Tasks" };
  for (const k of ["skills", "knowledge", "tech", "tasks"]) {
    if (parts[k] && parts[k].length) secs.push(`${label[k]}: ${parts[k].join("；")}`);
  }
  return {
    t: "O*NET",
    text: `${code} ${occ.title}${secs.length ? " — " + secs.join("；") : ""}`,
    url: `https://www.onetonline.org/link/summary/${code}`,
  };
}

/** 岗位 → O*NET-SOC 职业（静态 6 条） */
export const ROLE_SOC = {
  sec: "15-1212.00",
  qa: "15-1253.00",
  frontend: "15-1254.00",
  backend: "15-1252.00",
  ops: "15-1244.00",
  pm: "15-1299.09",
};

/** 中文技能名 → O*NET 要素英文名（规则词表，命中后仍需 COE 确认） */
export const ZH_ELEMENT = {
  需求分析: ["Systems Analysis"],
  技术方案: ["Technology Design"],
  网络诊断: ["Troubleshooting"],
  产品设计: ["Design"],
  项目管理: ["Management of Personnel Resources"],
};

/** O*NET Level（0–7）→ 我方 L1–L5 */
export function elementLevel(level) {
  const n = Math.round(((Number(level) || 0) / 7) * 5);
  return Math.min(5, Math.max(1, n));
}

/** 各表要素条数（概览页统计用） */
export function onetTotals() {
  const o = getOnet();
  let skills = 0, knowledge = 0, tech = 0, tasks = 0;
  for (const m of o.skills.values()) skills += m.size;
  for (const m of o.knowledge.values()) knowledge += m.size;
  for (const l of o.tech.values()) tech += l.length;
  for (const l of o.tasks.values()) tasks += l.length;
  return { occupations: o.occupations.size, skills, knowledge, tech, tasks };
}

/**
 * 岗位基线：该岗位 SOC 的 O*NET 要素 → 我方 L 级 → 与 roleReqs 比对
 * 返回 { soc: {code, title, description}, items, diffs }；roleId 不在 ROLE_SOC 返回 null
 */
export function roleBaseline(roleId, d) {
  const soc = ROLE_SOC[roleId];
  if (!soc) return null;
  const o = getOnet();
  const occ = o.occupations.get(soc) || { code: soc, title: "", description: "" };
  const aligns = (d.onetAlign || []).filter((a) => a.soc === soc);
  const reqs = new Map((d.roleReqs?.[roleId] || []).map(([sid, lv]) => [sid, lv]));
  const names = new Map((d.skills || []).map((s) => [s.id, s.name]));
  const byName = new Map();
  for (const s of d.skills || []) {
    for (const n of [s.name, ...(s.aliases || [])]) if (n) byName.set(String(n).toLowerCase(), s.id);
  }
  const ruleTech = new Set();
  for (const t of o.tech.get(soc) || []) if (byName.has(String(t.name).toLowerCase())) ruleTech.add(t.name);

  const items = [];
  const addRows = (kind, element, meta) => {
    const hits = aligns.filter((a) => a.kind === kind && a.element === element);
    if (!hits.length) {
      items.push({ kind, element, ...meta, skillId: null, skill: null, ours: -1, action: null });
      return;
    }
    for (const a of hits) {
      const cur = reqs.get(a.skillId);
      const our = cur === undefined ? 0 : cur;
      items.push({
        kind, element, ...meta,
        skillId: a.skillId,
        skill: names.get(a.skillId) || a.skillId,
        ours: cur === undefined ? -1 : cur,
        action: our === 0 ? "add" : meta.baseline > our ? "raise" : "keep",
      });
    }
  };

  for (const kind of ["skill", "knowledge"]) {
    const bucket = kind === "skill" ? o.skills : o.knowledge; // 缓存键是 skills（复数）
    for (const [name, v] of bucket.get(soc) || new Map()) {
      if (v.importance >= 3.5) {
        addRows(kind, name, { importance: v.importance, level: v.level, hot: false, demand: false, baseline: elementLevel(v.level) });
      }
    }
  }
  for (const t of o.tech.get(soc) || []) {
    // Hot Technology 是「全美所有职业招聘帖高频」，只有 In Demand 才是「该职业招聘帖高频」
    if (!t.demand) continue;
    const aligned = aligns.some((a) => a.kind === "tech" && a.element === t.name);
    if (!aligned && !ruleTech.has(t.name)) continue;
    addRows("tech", t.name, { importance: null, level: null, hot: !!t.hot, demand: !!t.demand, baseline: t.hot ? 2 : 1 });
  }
  const diffMap = new Map();
  for (const it of items) {
    if (it.action !== "add" && it.action !== "raise") continue;
    const cur = diffMap.get(it.skillId);
    if (!cur || it.baseline > cur.baseline) diffMap.set(it.skillId, it);
  }
  return {
    soc: { code: soc, title: occ.title, description: occ.description || "" },
    items,
    diffs: [...diffMap.values()], // 同一 skillId 多个要素对齐时取 baseline 最大的一条
  };
}

/** 把 diffs 里被选中的技能合入 roleReqs（只升不降） */
export function applyBaseline(reqs, diffs, skillIds) {
  const out = (reqs || []).map(([sid, lv]) => [sid, lv]);
  const want = new Set(skillIds || []);
  const added = [];
  const raised = [];
  let skipped = 0;
  for (const df of diffs) {
    if (!want.has(df.skillId)) continue;
    const i = out.findIndex(([sid]) => sid === df.skillId);
    const cur = i === -1 ? 0 : out[i][1];
    if (df.baseline <= cur) { skipped++; continue; }
    if (i === -1) {
      out.push([df.skillId, df.baseline]);
      added.push({ skillId: df.skillId, skill: df.skill, from: 0, to: df.baseline });
    } else {
      out[i][1] = df.baseline;
      raised.push({ skillId: df.skillId, skill: df.skill, from: cur, to: df.baseline });
    }
  }
  return { reqs: out, added, raised, skipped };
}

/** 规则候选锚点：tech 同名（Workplace Example = 技能名/别名）+ 中文词表命中 */
export function ruleAnchorCandidates(skills) {
  const o = getOnet();
  const byName = new Map();
  for (const s of skills || []) {
    for (const n of [s.name, ...(s.aliases || [])]) if (n) byName.set(String(n).toLowerCase(), s);
  }
  const out = [];
  const seen = new Set();
  const push = (c) => {
    const k = [c.skillId, c.soc, c.element, c.kind].join("|");
    if (seen.has(k)) return;
    seen.add(k);
    out.push(c);
  };
  for (const soc of Object.values(ROLE_SOC)) {
    const title = (o.occupations.get(soc) || {}).title || "";
    for (const t of o.tech.get(soc) || []) {
      const sk = byName.get(String(t.name).toLowerCase());
      if (sk) push({ skillId: sk.id, skill: sk.name, soc, title, element: t.name, kind: "tech", hot: !!t.hot, demand: !!t.demand, source: "rule" });
    }
    for (const [zh, els] of Object.entries(ZH_ELEMENT)) {
      const sk = byName.get(zh.toLowerCase());
      if (!sk) continue;
      for (const el of els) {
        for (const kind of ["skill", "knowledge"]) {
          const m = (kind === "skill" ? o.skills : o.knowledge).get(soc);
          if (m && m.has(el)) push({ skillId: sk.id, skill: sk.name, soc, title, element: el, kind, hot: false, demand: false, source: "rule" });
        }
      }
    }
  }
  return out;
}
