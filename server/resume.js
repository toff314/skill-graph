/**
 * 简历导入：PDF / DOCX / TXT / MD → 文本 → 命中技能词典关键词 → 写入待确认技能证据。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KEYWORD_HINTS } from "./ai.js";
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
