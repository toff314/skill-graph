/**
 * 技能相似检索（sgrep）：创建技能前用 sgrep（语义 + 关键词混合模式）找相似已有技能，避免再造重复技能。
 * - 词库导出到临时目录（每个技能一个 <id>.md：name / aliases / category / definition）
 * - 调 `sgrep "<名称>" <corpus> --json --explain -n 5 --model code`
 * - sgrep 不在 / 报错 / 超时 → 降级为本地归一化包含 + 字符 bigram 相似度
 * 设计：docs/prd-gamification.md §3.4
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findSkillByName } from "./standards.js";

const CORPUS_DIR = path.join(os.tmpdir(), "skillgraph-skill-corpus");

function sgrepBin() {
  if (process.env.SGREP_BIN && fs.existsSync(process.env.SGREP_BIN)) return process.env.SGREP_BIN;
  const exe = process.platform === "win32" ? ".exe" : "";
  const cands = [path.join(os.homedir(), ".cargo/bin/sgrep" + exe), "/usr/local/bin/sgrep", "/usr/bin/sgrep"];
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}

/** 把技能词典导出成 sgrep 可搜的语料目录（内容不变不重写，避免索引失效重建） */
export function syncSkillCorpus(d) {
  fs.mkdirSync(CORPUS_DIR, { recursive: true });
  const want = new Set();
  for (const s of d.skills || []) {
    const f = path.join(CORPUS_DIR, `${s.id}.md`);
    want.add(`${s.id}.md`);
    const txt = [
      `${s.name} (${s.id})`,
      `aliases: ${(s.aliases || []).join(", ")}`,
      `category: ${s.cat || ""}`,
      `definition: ${s.def || ""}`,
      "",
    ].join("\n");
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== txt) fs.writeFileSync(f, txt);
  }
  for (const f of fs.readdirSync(CORPUS_DIR)) {
    if (f.endsWith(".md") && !want.has(f)) fs.rmSync(path.join(CORPUS_DIR, f), { force: true });
  }
}

function ruleSimilar(d, query, limit = 5) {
  const q = String(query || "").toLowerCase().replace(/\s+/g, "");
  if (!q) return [];
  const bigrams = (x) => {
    const out = new Set();
    for (let i = 0; i < x.length - 1; i++) out.add(x.slice(i, i + 2));
    return out;
  };
  const qb = bigrams(q);
  const scored = [];
  for (const s of d.skills || []) {
    const names = [s.name, ...(s.aliases || [])].map((x) => String(x || "").toLowerCase().replace(/\s+/g, "")).filter(Boolean);
    let best = 0;
    for (const n of names) {
      if (!n) continue;
      if (n.includes(q) || q.includes(n)) best = Math.max(best, Math.min(n.length, q.length) >= 2 ? 0.9 : 0);
      const nb = bigrams(n);
      let inter = 0;
      for (const b of qb) if (nb.has(b)) inter++;
      const jac = qb.size + nb.size ? inter / (qb.size + nb.size - inter) : 0;
      best = Math.max(best, jac);
    }
    if (best >= 0.5) scored.push({ id: s.id, name: s.name, semantic: Math.round(best * 100) / 100, bm25: 0, fused: Math.round(best * 100) / 100 });
  }
  scored.sort((a, b) => b.semantic - a.semantic);
  return scored.slice(0, limit);
}

/** sgrep 语义 + 关键词混合检索技能；返回 [{id, name, semantic, bm25, fused}] */
export function searchSimilarSkills(d, query, { limit = 5, minSemantic = 0.8 } = {}) {
  if (process.env.SKILLGRAPH_SGREP_DISABLED === "1") return ruleSimilar(d, query, limit);
  const bin = sgrepBin();
  if (!bin) return ruleSimilar(d, query, limit);
  try {
    syncSkillCorpus(d);
    const out = execFileSync(bin, [String(query), CORPUS_DIR, "--json", "--explain", "-n", String(limit), "--model", "code"], {
      timeout: 20000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const arr = JSON.parse(out || "[]");
    const list = (Array.isArray(arr) ? arr : []).map((x) => {
      const id = path.basename(String(x.path || ""), ".md");
      const s = (d.skills || []).find((k) => k.id === id);
      const sc = x.scores || {};
      return { id, name: s ? s.name : id, semantic: sc.semantic || 0, bm25: sc.bm25_relative || 0, fused: sc.fused || 0 };
    });
    const filtered = list.filter((x) => x.id && x.semantic >= minSemantic);
    return (filtered.length ? filtered : list).slice(0, limit);
  } catch {
    return ruleSimilar(d, query, limit);
  }
}

/**
 * 创建技能前找已有相似技能：① name / aliases 精确 → ② sgrep 混合检索（强信号：关键词命中或 fused 高）
 * 返回 { skill, how } | null
 */
export function findSimilarSkill(d, name) {
  const exact = findSkillByName(d.skills, name);
  if (exact) return { skill: exact, how: "name" };
  const hits = searchSimilarSkills(d, name, { limit: 3 });
  const top = hits[0];
  if (!top) return null;
  const viaSgrep = !!(sgrepBin() && process.env.SKILLGRAPH_SGREP_DISABLED !== "1");
  const strong = viaSgrep ? top.bm25 >= 1 || top.fused >= 0.9 : top.semantic >= 0.9;
  if (!strong) return null;
  const s = (d.skills || []).find((k) => k.id === top.id);
  return s ? { skill: s, how: "sgrep" } : null;
}

/** 复用时把新名字记进已有技能的 aliases（下次直接用 name 命中） */
export function rememberAlias(skill, name) {
  const n = String(name || "").trim();
  if (!skill || !n) return;
  if (String(skill.name || "").trim().toLowerCase() === n.toLowerCase()) return;
  const list = new Set([...(skill.aliases || []), n]);
  skill.aliases = [...list];
}
