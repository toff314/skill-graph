/**
 * 简历导入：PDF / DOCX / TXT / MD → 文本 → 命中技能词典关键词 → 写入待确认技能证据。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { callLlm, parseJsonLoose, KEYWORD_HINTS } from "./ai.js";
import { JD_SKILL_KEYWORDS } from "./jd.js";
import { splitSkillName } from "./skillname.js";

const MAX_TEXT = 200_000;

/** 找可用的 Python 解释器：Windows 常见 python / py（python3 多为商店占位符），Linux/macOS 多为 python3 */
function pythonCandidates() {
  return process.platform === "win32"
    ? [
        ["python", []],
        ["py", ["-3"]],
        ["python3", []],
      ]
    : [
        ["python3", []],
        ["python", []],
      ];
}

function runPython(code, file) {
  let lastErr;
  for (const [bin, args] of pythonCandidates()) {
    try {
      return execFileSync(bin, [...args, "-c", code, file], { encoding: "utf8", timeout: 20000 });
    } catch (e) {
      lastErr = e;
      // 只有「解释器不存在」才换下一个候选（Windows 商店占位 python3 退出码为 9009）
      if (e.code !== "ENOENT" && e.status !== 9009) throw e;
    }
  }
  throw new Error(
    process.platform === "win32"
      ? "未安装 Python（DOCX 解析需要；winget install Python.Python.3.12）"
      : `未安装 Python（DOCX 解析需要；apt install python3）${lastErr ? `：${lastErr.message}` : ""}`
  );
}

export function extractResumeText(filename, base64) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  const buf = Buffer.from(String(base64 || ""), "base64");
  if (!buf.length) throw new Error("简历文件为空");
  if ([".txt", ".md", ".markdown"].includes(ext)) return buf.toString("utf8").slice(0, MAX_TEXT);

  const tmp = path.join(os.tmpdir(), `sg-resume-${Date.now()}${ext || ".bin"}`);
  fs.writeFileSync(tmp, buf);
  try {
    if (ext === ".pdf") {
      let text;
      try {
        text = execFileSync("pdftotext", ["-layout", tmp, "-"], { encoding: "utf8", timeout: 20000 });
      } catch (e) {
        if (e.code === "ENOENT") {
          throw new Error(
            process.platform === "win32"
              ? "未安装 pdftotext（Windows：winget install oschwartz10612.Poppler，装完重启服务）"
              : "未安装 pdftotext（Linux：apt install poppler-utils）"
          );
        }
        throw e;
      }
      if (!text.trim()) throw new Error("PDF 未提取到文本（可能是扫描件）");
      return text.slice(0, MAX_TEXT);
    }
    if (ext === ".docx") {
      const py =
        "import zipfile,re,sys\n" +
        "xml=zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf8','ignore')\n" +
        "print(re.sub(r'<[^>]+>',' ',xml))\n";
      const text = runPython(py, tmp);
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
const RESUME_SKILL_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "resume-review", "SKILL.md");

/** 加载 resume-review skill（去 frontmatter，缓存）：提示词唯一来源在 skills/resume-review/SKILL.md */
function resumeSkillTemplate() {
  const raw = fs.readFileSync(RESUME_SKILL_FILE, "utf8");
  return raw.replace(/^---[\s\S]*?\n---\s*\n/, "").trim();
}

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
  const vars = {
    GRADE_LINE: gradeT ? `候选人职级：${gradeT}（仅作参考；高职级不要一律给低分，以简历证据为准）` : "",
    SKILL_DICT: dict ? `公司现有技能词典（name 优先选用这些名称；词典没有的用通用技能名，≤20 字）：${dict}` : "",
    RESUME_TEXT: body,
  };
  return resumeSkillTemplate().replace(/\{\{(GRADE_LINE|SKILL_DICT|RESUME_TEXT)\}\}/g, (_, k) => vars[k]);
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
    const level = Math.max(1, Math.min(5, Math.round(Number(raw.level) || 2)));
    const evidence = String(raw.evidence || "").trim().slice(0, 160);
    const source = String(raw.source || "").trim().slice(0, 12);
    // 「CI/CD与自动化工具（Jenkins/Ansible/Helm）」这类拼接/超长名拆成单个短技能；拆分项共享原等级与证据
    for (const name of splitSkillName(raw.name)) {
      const low = name.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      out.push({ name, level, evidence, ...(source ? { source } : {}) });
      if (out.length >= 40) break;
    }
    if (out.length >= 40) break;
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
