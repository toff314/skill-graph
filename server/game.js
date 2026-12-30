/**
 * 游戏化：玩家等级（XP = 各技能分之和）、成就、任务、排行榜。
 * 设计：docs/prd-gamification.md §5.7 / §6
 */

const TITLES = [
  { max: 2, title: "见习冒险者" },
  { max: 5, title: "熟练冒险者" },
  { max: 9, title: "资深冒险者" },
  { max: 15, title: "精英冒险者" },
  { max: Infinity, title: "传奇冒险者" },
];

/** 玩家等级：每 100 XP 升 1 级；title 按等级段 */
export function playerLevel(person) {
  const skills = Object.values((person && person.skills) || {});
  const xp = Math.round(skills.reduce((s, e) => s + (Number(e && e.score) || 0), 0) * 10) / 10;
  const level = Math.max(1, Math.floor(xp / 100) + 1);
  const title = (TITLES.find((t) => level <= t.max) || TITLES[TITLES.length - 1]).title;
  const into = Math.round((xp % 100) * 10) / 10;
  return { xp, level, title, nextXp: level * 100, into, progress: Math.round((into / 100) * 100) };
}

function evCount(person) {
  let n = 0;
  for (const e of Object.values((person && person.skills) || {})) n += (e && e.ev ? e.ev.length : 0);
  return n;
}

/** 成就（徽章）：按当前数据实时判定是否解锁 */
export function achievements(d, person) {
  const entries = Object.entries((person && person.skills) || {});
  const maxLvl = Math.max(0, ...entries.map(([, e]) => Number(e && e.level) || 0));
  const selfN = entries.filter(([, e]) => Number(e && e.self) > 0).length;
  const leaderN = entries.filter(([, e]) => Number(e && e.leader) > 0).length;
  const wikiN = entries.reduce((s, [, e]) => s + ((e && e.ev) || []).filter((x) => x.t === "Wiki").length, 0);
  const tgN = entries.reduce((s, [, e]) => s + ((e && e.ev) || []).filter((x) => x.t === "工时系统").length, 0);
  const collect = ["tengyun", "wiki", "gitlab", "jira"].filter((k) => person && person[k]).length;
  const killed = (d.projects || []).filter((p) => p.status === "已完成" && (p.team || []).includes(person.id)).length;
  const list = [
    { id: "start", icon: "🌱", name: "初来乍到", desc: "建立自己的技能档案", ok: !!person },
    { id: "resume", icon: "📄", name: "简历画像", desc: "上传简历并完成 AI 分析", ok: !!(person && person.resume && person.resume.mode) },
    { id: "collect", icon: "🔌", name: "数据连接者", desc: "配置采集并采集过至少一类数据", ok: collect >= 1 },
    { id: "explorer", icon: "🧭", name: "技能探索者", desc: "掌握 ≥ 5 项技能", ok: entries.length >= 5 },
    { id: "expert", icon: "🏔", name: "专家之路", desc: "任意技能达到 L4", ok: maxLvl >= 4 },
    { id: "master", icon: "👑", name: "大师之巅", desc: "任意技能达到 L5", ok: maxLvl >= 5 },
    { id: "boss", icon: "🗡", name: "Boss 首杀", desc: "参与并击杀 1 个项目 Boss", ok: killed >= 1 },
    { id: "writer", icon: "📚", name: "知识输出者", desc: "Wiki 证据 ≥ 3 条", ok: wikiN >= 3 },
    { id: "hours", icon: "⏱", name: "工时达人", desc: "工时证据 ≥ 5 条", ok: tgN >= 5 },
    { id: "evaluator", icon: "⭐", name: "自评达人", desc: "为 ≥ 5 个技能做过自评", ok: selfN >= 5 },
    { id: "recognized", icon: "🤝", name: "被认可", desc: "主管给 ≥ 3 个技能打过分", ok: leaderN >= 3 },
  ];
  return { list: list.map((a) => ({ ...a, unlocked: !!a.ok })), unlocked: list.filter((a) => a.ok).length, total: list.length };
}

/** 任务（Quest）：引导用户走完技能积累的每一步，带进度条 */
export function quests(d, person) {
  const entries = Object.entries((person && person.skills) || {});
  const selfN = entries.filter(([, e]) => Number(e && e.self) > 0).length;
  const collect = ["tengyun", "wiki", "gitlab", "jira"].filter((k) => person && person[k]).length;
  const killed = (d.projects || []).filter((p) => p.status === "已完成" && (p.team || []).includes(person.id)).length;
  const evN = evCount(person);
  const hasResume = !!(person && person.resume && person.resume.mode);
  const list = [
    { id: "resume", name: "上传 / 更新简历", desc: "我的档案 → 上传 / 重新分析简历（AI 分析技能与等级）", current: hasResume ? 1 : 0, target: 1 },
    { id: "collect", name: "完成一次数据采集", desc: "我的档案 → 采集配置，填上自己的 MCP / token 保存即自动采集", current: Math.min(collect, 1), target: 1 },
    { id: "self", name: "给 3 个技能自评", desc: "证据链里给技能打 0–10 分（个人加一半）", current: Math.min(selfN, 3), target: 3 },
    { id: "boss", name: "参加一次 Boss 战", desc: "排兵布阵里组队并结项击杀 Boss", current: Math.min(killed, 1), target: 1 },
    { id: "evidence", name: "凑齐 10 条过程证据", desc: "工时系统 / Wiki / Git / Jira / 项目 证据累计 10 条", current: Math.min(evN, 10), target: 10 },
  ];
  return list.map((q) => ({ ...q, done: q.current >= q.target }));
}

/** 排行榜：按总 XP 排名（团队/个人） */
import { activePeople } from "./visibility.js";

export function leaderboard(d) {
  const list = activePeople(d).map((p) => {
    const lv = playerLevel(p);
    let top = null;
    for (const [sid, e] of Object.entries(p.skills || {})) {
      const sc = Number((e && e.score) || 0);
      if (!top || sc > top.score) top = { skill: sid, score: Math.round(sc) };
    }
    return { id: p.id, name: p.name, unit: p.unit || "未分组", role: p.role || "", xp: lv.xp, level: lv.level, title: lv.title, topSkill: top };
  });
  list.sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
  return list.map((x, i) => ({ rank: i + 1, ...x }));
}
