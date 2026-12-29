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
