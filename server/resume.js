/**
 * 简历导入：PDF / DOCX / TXT / MD → 文本 → 命中技能词典关键词 → 写入待确认技能证据。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { callLlm, parseJsonLoose, KEYWORD_HINTS } from "./ai.js";
import { JD_SKILL_KEYWORDS } from "./jd.js";

const MAX_TEXT = 200_000;

export function extractResumeText(filename, base64) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  const buf = Buffer.from(String(base64 || ""), "base64");
  if (!buf.length) throw new Error("简历文件为空");
  if ([".txt", ".md", ".markdown"].includes(ext)) return buf.toString("utf8").slice(0, MAX_TEXT);

  const tmp = path.join(os.tmpdir(), `sg-resume-${Date.now()}${ext || ".bin"}`);
  fs.writeFileSync(tmp, buf);
  try {
    if (ext === ".pdf") {
      const text = execFileSync("pdftotext", ["-layout", tmp, "-"], { encoding: "utf8", timeout: 20000 });
      if (!text.trim()) throw new Error("PDF 未提取到文本（可能是扫描件）");
      return text.slice(0, MAX_TEXT);
    }
    if (ext === ".docx") {
      const py =
        "import zipfile,re,sys\n" +
        "xml=zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf8','ignore')\n" +
        "print(re.sub(r'<[^>]+>',' ',xml))\n";
      const text = execFileSync("python3", ["-c", py, tmp], { encoding: "utf8", timeout: 20000 });
      if (!text.trim()) throw new Error("DOCX 未提取到文本");
      return text.slice(0, MAX_TEXT);
    }
    throw new Error(`不支持的简历格式：${ext || "未知"}（支持 PDF / DOCX / TXT / MD）`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** 按技能名 + KEYWORD_HINTS 关键词在简历文本里匹配，返回待确认的技能证据 */
export function extractResumeSkills(text, skills) {
  const low = text.toLowerCase();
  const out = [];
  for (const s of skills) {
    const words = [...new Set([s.name, ...(KEYWORD_HINTS[s.id] || [])].filter(Boolean))];
    const hits = words.filter((w) => low.includes(String(w).toLowerCase()));
    if (!hits.length) continue;
    const idx = low.indexOf(hits[0].toLowerCase());
    const snippet =
      idx >= 0
        ? text.slice(Math.max(0, idx - 24), idx + hits[0].length + 32).replace(/\s+/g, " ").trim()
        : `简历命中：${hits.join("、")}`;
    out.push({ skill: s.id, keywords: hits, level: hits.length >= 2 ? 3 : 2, snippet });
  }
  return out;
}

/** 从简历文本抽通用技能关键词（不依赖技能词典；用于词典为空/词典外关键词自动建技能） */
export function extractResumeKeywords(text) {
  const low = String(text || "").toLowerCase();
  const out = [];
  for (const kw of JD_SKILL_KEYWORDS) {
    if (low.includes(kw.toLowerCase())) out.push(kw);
  }
  return [...new Set(out)];
}

// ---------------- AI 简历分析（输出固定结构：技能 + 等级） ----------------

const RESUME_MAX_LLM_CHARS = 8000;
const RESUME_LEVEL_DEFS =
  "L1 了解（了解基本概念，能在指导下完成任务）；L2 熟练（能独立完成任务）；L3 精通（能负责模块设计、解决复杂问题）；L4 专家（能主导架构、技术攻关、带教他人）；L5 引领（公司/行业级影响力）";

/** 规则降级：词典命中技能 + 词典外关键词，统一成 [{name, level, evidence}] */
function ruleResumeSkills(text, skills) {
  const byId = new Map((skills || []).map((s) => [s.id, s]));
  const out = [];
  const covered = new Set();
  for (const m of extractResumeSkills(text, skills || [])) {
    const s = byId.get(m.skill);
    if (!s) continue;
    out.push({ name: s.name, level: m.level, evidence: m.snippet });
    for (const w of [s.name, ...(KEYWORD_HINTS[s.id] || [])]) covered.add(String(w).toLowerCase());
  }
  for (const kw of extractResumeKeywords(text)) {
    if (out.length >= 20) break;
    const low = kw.toLowerCase();
    if (covered.has(low)) continue;
    covered.add(low);
    out.push({ name: kw, level: 2, evidence: `简历关键词：${kw}` });
  }
  return out;
}

export function buildResumePrompt(text, { skills = [], gradeT = "" } = {}) {
  const dict = (skills || []).map((s) => s && s.name).filter(Boolean).slice(0, 120).join("、");
  return `你是网络安全企业的人力资源技能评估助手。请根据候选人简历，提取其技能并评定等级。

技能等级定义：${RESUME_LEVEL_DEFS}
${gradeT ? `候选人职级：${gradeT}（仅作参考，等级以简历证据为准；高职级不要一律给低分）` : ""}
${dict ? `公司现有技能词典（技能名，优先选用）：${dict}` : ""}

简历原文：
${String(text || "").slice(0, RESUME_MAX_LLM_CHARS)}

要求：
1. 只输出 JSON，不要任何解释文字。固定结构：{"skills":[{"name":"技能名","level":1,"evidence":"简历依据"}]}
2. 从简历中提取 5-25 项真实技能（需有项目/职责/成果支撑），按重要性从高到低排序。
3. level 取 1-5 的整数，严格按上面的等级定义，依据简历中的项目深度、职责范围、年限和影响力判定。
4. name 优先使用公司技能词典里的名称；词典没有的用通用技能名（≤20 字）。
5. evidence 用一句话引用简历中的事实依据（≤80 字）。
6. 不要编造简历里没有的技能。`;
}

/** 校验 / 截断 LLM 返回的固定结构：{skills:[{name, level, evidence}]} */
export function sanitizeResumeLlm(parsed) {
  const list = parsed && Array.isArray(parsed.skills) ? parsed.skills : [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const name = String(raw.name || "").trim().slice(0, 40);
    if (!name) continue;
    const low = name.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    const level = Math.max(1, Math.min(5, Math.round(Number(raw.level) || 2)));
    const evidence = String(raw.evidence || "").trim().slice(0, 160);
    out.push({ name, level, evidence });
    if (out.length >= 25) break;
  }
  return out;
}

/**
 * 简历分析：配了 LLM 就调 LLM（固定 JSON：{skills:[{name, level, evidence}]}），
 * 未配置或失败时降级为规则（mode=rule）。
 */
export async function analyzeResumeWithLlm(text, { skills = [], gradeT = "", llm } = {}) {
  const fallback = { mode: "rule", skills: ruleResumeSkills(text, skills) };
  try {
    // k2.x 等带思考块的模型，思考也占 max_tokens：给小了会把 JSON 截断成半截
    const res = await callLlm(llm, buildResumePrompt(text, { skills, gradeT }), { maxTokens: 6000, timeoutMs: 90000 });
    if (!res || !res.text) return fallback;
    const parsed = parseJsonLoose(res.text);
    const list = sanitizeResumeLlm(parsed);
    if (!list.length) throw new Error("LLM 返回格式不符合要求");
    return { mode: "llm", model: res.model, skills: list };
  } catch (e) {
    return { ...fallback, error: String(e && e.message ? e.message : e) };
  }
}
