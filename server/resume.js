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

const RESUME_MAX_LLM_CHARS = 12000;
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
  // 压缩排版空白（pdftotext -layout 会有很多空格），减少 token 与思考量
  const body = String(text || "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, RESUME_MAX_LLM_CHARS);
  return `你是资深技术招聘与技能评估专家。请逐段通读候选人简历（自我评价、职业技能、工作经历、项目经历、获奖经历、资格证书、专利等），提取技能与等级，并整理简历画像。

技能等级标准（1-5，按证据定级，不要一律给低分）：
- L5 引领：公司 / 行业级影响力 —— 集团级个人荣誉（年度之星 / 年度之星等）、专利第一作者、技术委员会负责人、制定公司级规范
- L4 专家：主导架构 / 技术攻关 / 带教 —— 项目 Owner / 架构师，主导系统或核心模块设计，量化成果（性能/效率成倍提升），带团队或导师
- L3 精通：能负责模块设计、解决复杂问题 —— 简历明确写「精通某技术」，或独立负责核心模块设计开发
- L2 熟练：能独立完成任务 —— 简历写「熟练」「熟悉」，或在多个项目中反复使用
- L1 了解：了解基本概念、在指导下完成（「了解」或一笔带过）

⚠ 定级硬要求：简历里明确写「精通」、或承担 Owner / 架构师 / 团队负责人、或成果有量化数据的技能，**至少 L3-L4**；有集团级获奖 / 专利 / 技术委员会 / 导师职责的，给 L4-L5。不要因为保守把所有技能压到 L1-L2。

${gradeT ? `候选人职级：${gradeT}（仅作参考；高职级不要一律给低分，以简历证据为准）` : ""}
${dict ? `公司现有技能词典（name 优先选用这些名称；词典没有的用通用技能名，≤20 字）：${dict}` : ""}

简历原文：
${body}

只输出 JSON，不要任何解释文字。固定结构：
{"summary":"2-3 句候选人画像（职级/职位、核心领域、代表项目与荣誉）",
 "skills":[{"name":"技能名","level":1,"evidence":"简历原文依据（≤80 字）","source":"职业技能|工作经历|项目经历|获奖|证书|专利"}],
 "highlights":{"positions":["公司 / 职位 / 时间"],"projects":["项目名（角色 / 亮点）"],"awards":["奖项（年份）"],"certs":["证书"],"patents":["专利"]}}

要求：
1. skills 8-30 项，必须覆盖「职业技能」里逐项列出的技术（精通/熟练/熟悉/掌握 都要提，别漏 MySQL/PostgreSQL/Redis/Elasticsearch/ClickHouse/Nginx/OpenStack/Docker/K8s/CI-CD 等）；按重要度排序。
2. level 取 1-5 整数，按上面标准并结合「精通/熟练/熟悉」措辞、项目角色（Owner/架构师/负责人）、量化成果、获奖与带教；「精通」+ Owner 的技能不能给 L1/L2。
3. evidence 用简历原文事实（可缩写），不要编造。
4. highlights 只列简历中真实出现的内容，每类最多 8 条，没有就给 []；「获奖经历」必须提取。
5. 「工作经历」里的职位、「项目经历」「资格证书」「专利」都要在 highlights 里体现。`;
}

const HL_KEYS = ["positions", "projects", "awards", "certs", "patents"];

/** 校验简历画像 highlights（职位 / 项目 / 获奖 / 证书 / 专利） */
export function sanitizeHighlights(parsed) {
  const h = parsed && parsed.highlights && typeof parsed.highlights === "object" ? parsed.highlights : {};
  const out = {};
  for (const k of HL_KEYS) {
    const arr = Array.isArray(h[k]) ? h[k] : [];
    out[k] = [...new Set(arr.map((x) => String(x || "").trim().slice(0, 120)).filter(Boolean))].slice(0, 8);
  }
  return out;
}

/** 校验 / 截断 LLM 返回的固定结构：{skills:[{name, level, evidence, source}]} */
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
    const source = String(raw.source || "").trim().slice(0, 12);
    out.push({ name, level, evidence, ...(source ? { source } : {}) });
    if (out.length >= 30) break;
  }
  return out;
}

/**
 * 简历分析：配了 LLM 就调 LLM（固定 JSON：{skills:[{name, level, evidence}]}），
 * 未配置或失败时降级为规则（mode=rule）。
 */
export async function analyzeResumeWithLlm(text, { skills = [], gradeT = "", llm } = {}) {
  const fallback = { mode: "rule", skills: ruleResumeSkills(text, skills), summary: "", highlights: sanitizeHighlights(null) };
  try {
    // k2.x 等带思考块的模型，思考也占 max_tokens：给小了会只吐 thinking / 把 JSON 截断（实测完整简历要 ~15k）
    const res = await callLlm(llm, buildResumePrompt(text, { skills, gradeT }), { maxTokens: 16000, timeoutMs: 180000 });
    if (!res || !res.text) return fallback;
    const parsed = parseJsonLoose(res.text);
    const list = sanitizeResumeLlm(parsed);
    if (!list.length) throw new Error("LLM 返回格式不符合要求");
    return {
      mode: "llm",
      model: res.model,
      skills: list,
      summary: String((parsed && parsed.summary) || "").trim().slice(0, 300),
      highlights: sanitizeHighlights(parsed),
    };
  } catch (e) {
    return { ...fallback, error: String(e && e.message ? e.message : e) };
  }
}
