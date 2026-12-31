/**
 * 游戏化核心：技能分（0–100）= 过程分（≤80）+ 自评（0–10）+ 领导评（0–10）；
 * 过程分来自各类数据源的公式；项目 = 打 Boss（血量 / 战力 / 击杀奖励）。
 * 设计：docs/prd-gamification.md §5
 */
import { levelOfScore } from "./standards.js";
import { activePeople } from "./visibility.js";

const round1 = (x) => Math.round((Number(x) || 0) * 10) / 10;

/** 简历 AI 等级 → 起始分（等级区间中点：L1 10 / L2 30 / L3 50 / L4 70 / L5 90） */
export const RESUME_BASE = [0, 10, 30, 50, 70, 90];

/** 过程分（简历初评基准分 + 证据增量，上限 80） */
export function processScore(person, sid) {
  const entry = (person.skills || {})[sid] || {};
  const ev = entry.ev || [];
  const n = (t) => ev.filter((e) => e && e.t === t).length;
  const rl = Math.max(0, Math.min(5, Number(entry.resumeLevel) || 0));
  const cl = Math.max(0, Math.min(5, Number(entry.collectLevel) || 0));
  // 简历 / 采集 AI 初评各自的等级→分数段中点；取两者较高者做基准（L4 专家 → 70，L5 引领 → 90）
  const base = Math.max(RESUME_BASE[rl] || 0, RESUME_BASE[cl] || 0);
  const bonus = Math.min(
    20,
    Math.min(10, 2 * n("工时系统")) + // 工时：每条证据 2 分
      Math.min(5, 1.25 * n("Wiki")) + // Wiki：每篇 1.25 分
      Math.min(5, 1.25 * n("GitLab")) + // Git：每次 1.25 分
      Math.min(5, 1.25 * n("Jira")) + // Jira：每 issue 1.25 分
      Math.min(10, ev.filter((e) => e && e.t === "项目").reduce((s, e) => s + (Number(e.pts) || 3), 0))
  );
  return Math.min(80, round1(base + bonus));
}

/** 技能分 = 过程分 + 自评（≤10）+ 领导评（≤10），上限 100；level 由分数门槛推导（20/40/60/80） */
export function skillScore(person, sid) {
  const entry = (person.skills || {})[sid] || {};
  const process = processScore(person, sid);
  const self = Math.max(0, Math.min(10, Number(entry.self) || 0));
  const leader = Math.max(0, Math.min(10, Number(entry.leader) || 0));
  const score = Math.min(100, round1(process + self + leader));
  return { score, level: levelOfScore(score), process, self, leader };
}

/** 把 score / level 回写到 person.skills[sid]（前端雷达、技能树直接读 level）；分数变化时记一笔成长历史 */
export function recalcSkill(person, sid, opts = {}) {
  if (!person || !person.skills || !person.skills[sid]) return null;
  const r = skillScore(person, sid);
  const prev = person.skills[sid].score;
  person.skills[sid].score = r.score;
  person.skills[sid].level = r.level;
  person.skills[sid].process = r.process;
  if (prev !== r.score) {
    person.scoreHistory = person.scoreHistory || [];
    person.scoreHistory.push({
      at: new Date().toISOString(),
      skillId: sid,
      score: r.score,
      level: r.level,
      source: opts.source || "recalc",
      reason: opts.reason || "",
    });
    if (person.scoreHistory.length > 2000) person.scoreHistory = person.scoreHistory.slice(-2000);
  }
  return r;
}

export function recalcPerson(person, opts = {}) {
  for (const sid of Object.keys((person && person.skills) || {})) recalcSkill(person, sid, opts);
}

/** 返回本次新记了多少条成长历史（调用方可据此决定是否落盘） */
export function recalcAll(d) {
  let n = 0;
  for (const p of d.people || []) {
    const before = (p.scoreHistory || []).length;
    recalcPerson(p);
    n += (p.scoreHistory || []).length - before;
  }
  return n;
}

// ---------------- 项目 = 打 Boss ----------------

/** Boss 血量 = Σ 需求(min×20×count)；队伍战力 = Σ 成员按需求加权的技能分（同单位，比值 ≥1 可击杀） */
export function bossStats(d, project) {
  const needs = project.need || [];
  const items = needs.map((n) => {
    const min = Math.max(1, Number(n.min) || 1);
    const count = Math.max(1, Number(n.count) || 1);
    return { skill: n.skill, min, count, hp: min * 20 * count };
  });
  const maxHp = items.reduce((s, x) => s + x.hp, 0);
  const people = d.people || [];
  const team = (project.team || []).map((pid) => {
    const p = people.find((x) => x.id === pid);
    let power = 0;
    for (const it of items) {
      const sc = Math.min(100, Number((p && p.skills && p.skills[it.skill] && p.skills[it.skill].score) || 0));
      power += (sc / 100) * it.hp;
    }
    return { pid, name: p ? p.name : pid, power: round1(power) };
  });
  const teamPower = round1(team.reduce((s, t) => s + t.power, 0));
  const ratio = maxHp ? Math.round((teamPower / maxHp) * 100) / 100 : 0;
  const gaps = items
    .map((it) => {
      let best = 0;
      for (const pid of project.team || []) {
        const p = people.find((x) => x.id === pid);
        best = Math.max(best, Number((p && p.skills && p.skills[it.skill] && p.skills[it.skill].score) || 0));
      }
      return { skill: it.skill, need: it.min * 20, best: Math.round(best), ok: best >= it.min * 20 };
    })
    .filter((g) => !g.ok);
  const killed = project.status === "已完成";
  return { hp: killed ? 0 : maxHp, maxHp, teamPower, ratio, team, gaps, killed, boss: project.boss || null };
}

/** 项目结项 = 击杀 Boss：给参与成员的相关技能加「项目」证据（pts = 5 + 10×贡献占比），写 xpEvents */
export function killBoss(d, project, actor) {
  const stats = bossStats(d, project);
  const rewards = [];
  if (project.status === "已完成" && project.boss && project.boss.killedAt) return { stats, rewards };
  const day = new Date().toISOString().slice(0, 10);
  project.status = "已完成";
  project.boss = { hp: 0, maxHp: stats.maxHp, killedAt: day, ratio: stats.ratio };
  stats.killed = true;
  stats.hp = 0;
  stats.boss = project.boss;
  d.xpEvents = d.xpEvents || [];
  const needSkills = [...new Set((project.need || []).map((n) => n.skill))];
  for (const t of stats.team) {
    const p = (d.people || []).find((x) => x.id === t.pid);
    if (!p) continue;
    const share = stats.teamPower > 0 ? t.power / stats.teamPower : 0;
    const exp = round1(5 + 10 * share);
    p.skills = p.skills || {};
    const targets = needSkills.filter((sid) => p.skills[sid]);
    for (const sid of targets) {
      const entry = p.skills[sid];
      entry.ev = entry.ev || [];
      entry.ev.push({ t: "项目", d: day, text: `击杀 Boss「${project.name}」（贡献 ${Math.round(share * 100)}%）`, pts: exp });
      recalcSkill(p, sid, { source: "project", reason: `击杀 Boss「${project.name}」` });
      d.xpEvents.unshift({
        id: `X${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        personId: p.id,
        skillId: sid,
        source: "project",
        delta: exp,
        reason: `击杀 Boss「${project.name}」`,
        actor: actor || "系统",
      });
    }
    rewards.push({ pid: p.id, name: p.name, exp, share: Math.round(share * 100), skills: targets });
  }
  d.xpEvents = d.xpEvents.slice(0, 500);
  return { stats, rewards };
}

// ---------------- HRBP 战略视角 ----------------

/** 团队战力排行 / 技能缺口 / 单点风险（某技能分 ≥60 的人只有 1 个） */
export function teamStrategy(d) {
  const people = activePeople(d);
  const rows = []; // [{ id?, team, parentId?, depth?, leader?, members: [person] }]

  if ((d.orgs || []).length) {
    // 按组织树聚合：每个节点 = 它 + 所有下级组织的成员
    const orgs = d.orgs;
    const children = new Map();
    for (const o of orgs) {
      const k = o.parentId || null;
      if (!children.has(k)) children.set(k, []);
      children.get(k).push(o);
    }
    const subtreeIds = (id) => {
      const out = new Set([id]);
      const walk = (x) => {
        for (const c of children.get(x) || []) if (!out.has(c.id)) { out.add(c.id); walk(c.id); }
      };
      walk(id);
      return out;
    };
    const seen = new Set();
    const walk = (pid, depth) => {
      const list = (children.get(pid) || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)));
      for (const o of list) {
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        const ids = subtreeIds(o.id);
        const members = people.filter((p) => p.orgId && ids.has(p.orgId));
        const leader = (people.find((p) => p.id === o.leaderId) || {}).name || "";
        rows.push({ id: o.id, team: o.name, parentId: o.parentId || null, depth, leader, members });
        walk(o.id, depth + 1);
      }
    };
    walk(null, 0);
    // 孤儿节点（父节点不存在的）兜底展示
    for (const o of orgs) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      rows.push({ id: o.id, team: o.name, parentId: o.parentId || null, depth: 0, leader: "", members: people.filter((p) => p.orgId === o.id) });
    }
    const noOrg = people.filter((p) => !p.orgId || !orgs.some((o) => o.id === p.orgId));
    if (noOrg.length) rows.push({ team: "未分组", members: noOrg });
  } else {
    // 没有组织树（旧数据）：退回按 unit 字符串分组，按战力排序
    const byTeam = new Map();
    for (const p of people) {
      const key = p.unit || "未分组";
      if (!byTeam.has(key)) byTeam.set(key, []);
      byTeam.get(key).push(p);
    }
    for (const [name, members] of byTeam) rows.push({ team: name, members });
  }

  // 成员集合与下级完全相同的父节点折叠：避免同一团队在 4 级组织里重复出现
  const sigOf = (r) => r.members.map((p) => p.id).sort().join(",");
  const rowsForView = rows.filter((r) => !rows.some((c) => c.parentId && c.parentId === r.id && sigOf(c) === sigOf(r)));

  const teams = [];
  for (const r of rowsForView) {
    const members = r.members;
    if (!members.length) continue; // 空组织不占战力排行（避免 178 个空节点的列表）
    let sum = 0;
    const maxBySkill = new Map();
    for (const p of members) {
      for (const [sid, e] of Object.entries(p.skills || {})) {
        const sc = Number(e.score) || 0;
        sum += sc;
        maxBySkill.set(sid, Math.max(maxBySkill.get(sid) || 0, sc));
      }
    }
    const topSkills = [...maxBySkill.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([sid, sc]) => ({ skill: sid, score: Math.round(sc) }));
    teams.push({
      id: r.id || null,
      team: r.team,
      parentId: r.parentId || null,
      depth: r.depth || 0,
      leader: r.leader || "",
      members: members.length,
      strength: Math.round(sum),
      efficiency: members.length ? Math.round((sum / members.length) * 10) / 10 : 0,
      topSkills,
    });
  }
  if (!(d.orgs || []).length) teams.sort((a, b) => b.strength - a.strength);

  const risks = [];
  for (const s of d.skills || []) {
    const holders = people.filter((p) => Number((((p.skills || {})[s.id] || {}).score) || 0) >= 60);
    if (holders.length === 1) risks.push({ skill: s.id, name: s.name, holder: holders[0].name });
  }

  const gaps = [];
  for (const r of rowsForView) {
    const members = r.members;
    const roles = [...new Set(members.map((p) => p.role).filter(Boolean))];
    for (const rid of roles) {
      for (const [sid, min] of d.roleReqs[rid] || []) {
        const need = (Number(min) || 1) * 20;
        const best = members.reduce((m, p) => Math.max(m, Number((((p.skills || {})[sid] || {}).score) || 0)), 0);
        if (best < need) gaps.push({ team: r.team, role: rid, skill: sid, need, best: Math.round(best) });
      }
    }
  }
  gaps.sort((a, b) => b.need - b.best - (a.need - a.best));

  return { teams, risks, gaps: gaps.slice(0, 15) };
}
