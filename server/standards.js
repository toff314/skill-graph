/**
 * 技能标准：默认 5 级（分数化门槛）、固定 7 类、同义词去重、AI 补全定义/别名/5 级描述。
 * 设计文档：docs/prd-gamification.md §3
 */
import { callLlm, parseJsonLoose } from "./ai.js";

export const DEFAULT_CATEGORIES = ["云安全", "后端", "前端", "测试", "运维交付", "产品/项目管理", "通用能力"];

/** 通用 5 级：低分门槛 = L1 1，L2 20，L3 40，L4 60，L5 80 */
export const DEFAULT_LEVELS = [
  { n: 1, name: "L1 了解", desc: "了解基本概念，能在指导下完成任务", min: 1, max: 19 },
  { n: 2, name: "L2 熟练", desc: "能独立完成任务", min: 20, max: 39 },
  { n: 3, name: "L3 精通", desc: "能负责模块设计、解决复杂问题", min: 40, max: 59 },
  { n: 4, name: "L4 专家", desc: "能主导架构、技术攻关、带教他人", min: 60, max: 79 },
  { n: 5, name: "L5 引领", desc: "公司 / 行业级影响力", min: 80, max: 100 },
];

export const LEVEL_SCORE = [0, 20, 40, 60, 80]; // 达到 L1..L5 的最低分

export function levelOfScore(score) {
  const s = Number(score) || 0;
  if (s >= 80) return 5;
  if (s >= 60) return 4;
  if (s >= 40) return 3;
  if (s >= 20) return 2;
  if (s > 0) return 1;
  return 0;
}

/** 补齐默认 7 类 + 通用 5 级定义（空租户也能看到等级标准） */
export function ensureStandards(d) {
  if (!d) return;
  if (!Array.isArray(d.categories)) d.categories = [];
  for (const c of DEFAULT_CATEGORIES) if (!d.categories.includes(c)) d.categories.push(c);
  if (!Array.isArray(d.levels) || d.levels.length < 5) d.levels = DEFAULT_LEVELS.map((x) => ({ ...x }));
}

/** 同义词组：第 1 个是规范名；同组出现多个技能时合并到规范名 */
export const SYNONYM_GROUPS = [
  ["Kubernetes", "K8s"],
  ["容器", "Docker"],
  ["Go", "Golang"],
];

function norm(x) {
  return String(x || "").trim().toLowerCase().replace(/\s+/g, "");
}

function dedupeEv(list) {
  const seen = new Set();
  const out = [];
  for (const e of list || []) {
    const k = `${e.t}|${e.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

function mergeSkillEntry(a, b) {
  if (!a) return b;
  return {
    ...a,
    level: Math.max(Number(a.level) || 0, Number(b.level) || 0),
    score: Math.max(Number(a.score) || 0, Number(b.score) || 0),
    self: Math.max(Number(a.self) || 0, Number(b.self) || 0),
    leader: Math.max(Number(a.leader) || 0, Number(b.leader) || 0),
    ev: dedupeEv([...(a.ev || []), ...(b.ev || [])]),
  };
}

/** 同义词合并去重：人员技能 / 岗位矩阵 / 项目需求 里的引用一并改到规范 id。返回 [[被合并名, 规范名], ...] */
export function dedupeSkills(d) {
  const merged = [];
  const findSkill = (name) => (d.skills || []).find((s) => norm(s.name) === norm(name));

  for (const group of SYNONYM_GROUPS) {
    const members = group.map(findSkill).filter(Boolean);
    if (members.length < 2) continue;
    const canon = members[0];
    for (const other of members.slice(1)) {
      if (other.id === canon.id) continue;
      const aliases = new Set([...(canon.aliases || []), other.name, ...(other.aliases || [])].filter(Boolean));
      aliases.delete(canon.name);
      canon.aliases = [...aliases];
      if ((!canon.levels || canon.levels.length < 5) && other.levels && other.levels.length >= 5) canon.levels = other.levels;
      if (canon.def && /待 COE 补充/.test(canon.def) && other.def && !/待 COE 补充/.test(other.def)) canon.def = other.def;
      canon.src = [...new Set([...(canon.src || []), ...(other.src || [])])];

      for (const p of d.people || []) {
        const a = p.skills && p.skills[other.id];
        if (!a) continue;
        p.skills[canon.id] = mergeSkillEntry(p.skills[canon.id], a);
        delete p.skills[other.id];
      }
      for (const rid of Object.keys(d.roleReqs || {})) {
        const map = new Map();
        for (const [sid, min] of d.roleReqs[rid] || []) {
          const id = sid === other.id ? canon.id : sid;
          map.set(id, Math.max(Number(map.get(id)) || 0, Number(min) || 0));
        }
        d.roleReqs[rid] = [...map.entries()];
      }
      for (const pr of d.projects || []) {
        for (const n of pr.need || []) if (n.skill === other.id) n.skill = canon.id;
      }
      d.skills = d.skills.filter((s) => s.id !== other.id);
      merged.push([other.name, canon.name]);
    }
  }
  return merged;
}

/** 需要 AI 补标准的技能：def 还是占位文字，或缺 5 级描述 */
export function needsStandardize(s) {
  return !Array.isArray(s.levels) || s.levels.length < 5 || !s.def || /待 COE 补充/.test(s.def);
}

export function buildStandardizePrompt(skills) {
  const lines = skills.map((s) => `${s.id} | ${s.name} | ${s.cat || ""} | ${s.def || ""}`).join("\n");
  return `你是企业技能标准治理助手。请为下面的技能补全标准信息（一句话定义、别名、5 级行为描述）。

技能列表（id | 名称 | 类别 | 现有定义）：
${lines}

要求：
1. 只输出 JSON，不要任何解释文字。固定结构：{"skills":[{"id":"SK01","def":"一句话定义","aliases":["别名"],"levels":["L1描述","L2描述","L3描述","L4描述","L5描述"]}]}
2. def：一句话说清「这个技能是什么」（≤60 字），不要用技能名做占位，不要出现「待 COE 补充」。
3. aliases：常见同义词 / 缩写（≤4 个），没有就给 []。
4. levels：固定 5 条、从 L1 到 L5 递进，行为化描述（能做什么，≤40 字）；等级定义参考：L1 了解基本概念 / L2 独立完成 / L3 模块设计与解决复杂问题 / L4 主导架构、攻坚、带教 / L5 公司或行业影响力。
5. 必须为列表里的每个 id 返回一条。`;
}

/** 校验 LLM 返回的固定结构：{skills:[{id, def, aliases, levels[5]}]} */
export function sanitizeStandardized(parsed, validIds) {
  const list = parsed && Array.isArray(parsed.skills) ? parsed.skills : [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.id || "").trim();
    if (!id || (validIds && !validIds.has(id)) || seen.has(id)) continue;
    const def = String(raw.def || "").trim().slice(0, 120);
    const levels = (Array.isArray(raw.levels) ? raw.levels : []).map((x) => String(x || "").trim().slice(0, 80)).filter(Boolean);
    if (!def || levels.length < 5) continue;
    const aliases = [...new Set((Array.isArray(raw.aliases) ? raw.aliases : []).map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 4);
    seen.add(id);
    out.push({ id, def, aliases, levels: levels.slice(0, 5) });
  }
  return out;
}

/**
 * AI 补全技能标准（分批，默认每批 8 个）。
 * 写入 d.skills 的 def / aliases / levels；加 standardizedBy/At；verified 保持 false（等 COE 确认）。
 */
export async function standardizeSkillsWithLlm(d, { skills, llm, batchSize = 8 } = {}) {
  const todo = (skills || d.skills || []).filter(needsStandardize);
  if (!todo.length) return { mode: "none", updated: 0, message: "全部技能已有标准（def + 5 级描述）" };
  const validIds = new Set(todo.map((s) => s.id));
  const updated = [];
  let model = "";
  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    const res = await callLlm(llm, buildStandardizePrompt(batch), { maxTokens: 8000, timeoutMs: 120000 });
    if (!res || !res.text) return { mode: "rule", updated: updated.length, updatedIds: updated, message: "LLM 未配置或调用失败，未改动" };
    model = res.model || model;
    const parsed = parseJsonLoose(res.text);
    const list = sanitizeStandardized(parsed, validIds);
    if (!list.length) continue;
    const today = new Date().toISOString().slice(0, 10);
    for (const it of list) {
      const s = d.skills.find((x) => x.id === it.id);
      if (!s) continue;
      s.def = it.def;
      s.aliases = [...new Set([...(s.aliases || []).filter((a) => a && a !== s.name), ...it.aliases])];
      s.levels = it.levels;
      s.standardizedBy = "llm";
      s.standardizedAt = today;
      updated.push(s.id);
    }
  }
  return { mode: "llm", model, updated: updated.length, updatedIds: updated };
}
