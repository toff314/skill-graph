/**
 * 技能名规范：一个技能名只写一个具体技能、要短（≤20 字）。
 * - splitSkillName：把 AI 返回的「拼接/超长」技能名（括号、斜杠、顿号、逗号、与/和…）拆成单个短技能名
 * - skillNameError：手动创建 / 改名 / 候选审批时的校验（不通过返回错误文案）
 */

/** 技能名最多字符数：一个技能名只写一个具体技能，太长应该拆开 */
export const SKILL_NAME_MAX = 20;

/** 固定写法里允许出现斜杠/加号的白名单（其余斜杠/加号都当「多个技能拼在一起」的分隔符；API/SDK 这种不算） */
const ATOMIC_TOKEN_RE = /(?<![A-Za-z])(?:C\/C\+\+|CI\/CD|TCP\/IP|I\/O|A\/B|C\+\+)(?![A-Za-z])/g;

/** 拆出来的泛化词组（只是一类词，不是具体技能），不建技能 */
const GENERIC_SKILL_PARTS = new Set(["工具", "工具链", "工具集", "自动化工具", "技术", "技术栈", "框架", "平台", "其他", "通用能力", "综合能力", "等"]);

/** 按连接词「与/和/及/或/以及」拆开（只有两侧都 ≥2 字才拆，避免误伤「参与」「及时」这类词） */
function splitByConjunction(text) {
  const out = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    let len = 0;
    if (ch === "与" || ch === "和" || ch === "及" || ch === "或") len = 1;
    else if (ch === "以" && text[i + 1] === "及") len = 2;
    if (len) {
      const left = text.slice(start, i).trim();
      const right = text.slice(i + len).trim();
      if (left.length >= 2 && right.length >= 2) {
        out.push(left);
        start = i + len;
        i += len;
        continue;
      }
    }
    i++;
  }
  out.push(text.slice(start).trim());
  return out;
}

/**
 * 把一个技能名拆成多个「单个、短」的技能名：
 * 括号里列举的（含旧数据被截断没闭合的括号）、斜杠 / 顿号 / 逗号 / 分号 / 竖线 / & / + 拼的、
 * 「A与B」并列的，都拆开；拆分后每项 ≤ SKILL_NAME_MAX 字，仍超长的直接丢弃（不截断成半截）。
 * 合法写法（CI/CD、TCP/IP、C++、Node.js、Spring Boot）保持原样。
 */
export function splitSkillName(raw) {
  const src = String(raw || "").trim().replace(/\s+/g, " ");
  if (!src) return [];
  // 1) 括号 → 分隔符（括号里通常是列举的工具）
  let s = src.replace(/[（(\[【{《<]/g, "/").replace(/[）)\]】}》>]/g, "/");
  // 2) 保护合法写法（CI/CD、TCP/IP、C++），避免被当分隔符拆坏
  const tokens = [];
  s = s.replace(ATOMIC_TOKEN_RE, (m) => {
    tokens.push(m);
    return `\u0000${tokens.length - 1}\u0000`;
  });
  // 3) 其余列表分隔符统一成 /
  s = s.replace(/[\/／\\、,，;；|｜&＆+＋·•]+/g, "/");
  const out = [];
  const seen = new Set();
  for (const rawPart of s.split("/")) {
    const restored = rawPart.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
    for (let part of splitByConjunction(restored)) {
      part = part.trim().replace(/^(以及|等)+/, "").replace(/(以及|等)+$/, "").trim();
      if (!part || GENERIC_SKILL_PARTS.has(part)) continue;
      if (/^[\p{P}\p{S}\s]+$/u.test(part)) continue; // 只剩标点/符号的丢弃（注意 \W 不含中文，不能用来判空）
      if (part.length > SKILL_NAME_MAX) continue; // 超长不截断：宁可不建，也不产生半截技能名
      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(part);
    }
  }
  return out;
}

/** 手动创建 / 改名 / 审批候选时的技能名校验：通过返回 ""，不通过返回错误文案 */
export function skillNameError(name) {
  const s = String(name || "").trim();
  if (!s) return "技能名称必填";
  if (s.length > SKILL_NAME_MAX) return `技能名太长（${s.length} 字，最多 ${SKILL_NAME_MAX} 字）：一个技能只写一个具体名称，多个技能请拆开分别创建`;
  if (/[（()）\[\]【】{}｛｝《》<>]/.test(s)) return "技能名不要带括号：括号里列举的多个工具请拆开分别创建";
  const stripped = s.replace(ATOMIC_TOKEN_RE, ""); // 去掉 CI/CD、C++ 这类合法写法后再看有没有分隔符
  if (/[\/／\\、,，;；|｜&＆+＋·•]/.test(stripped)) return "技能名不要用斜杠、逗号、顿号、加号等把多个技能拼在一起：请拆开分别创建";
  if (splitByConjunction(s).length > 1) return "技能名不要用「与/和/及/或」把多个技能连在一起：请拆开分别创建";
  return "";
}
