/**
 * HRBP 战略规划：按「岗位技能矩阵 × 组织现状」算缺口，生成可编辑的规划项（目标等级/目标人数 + 行动：招聘/培训/项目/导师）。
 * 计划存 store.data.strategyPlans，读取时实时算当前达标人数与进度。
 */
import { activePeople, orgSubtreeIds } from "./visibility.js";

function scopePeople(d, orgId) {
  const people = activePeople(d);
  if (!orgId) return people;
  const ids = orgSubtreeIds(d, orgId);
  return people.filter((p) => p.orgId && ids.has(p.orgId));
}

function levelOf(p, sid) {
  return Number((((p.skills || {})[sid] || {}).level) || 0);
}

/** 自动建议规划项：按岗位技能矩阵（roleReqs）对比成员现状，缺的列出来 */
export function suggestPlanItems(d, orgId = null) {
  const people = scopePeople(d, orgId);
  const byRole = new Map();
  for (const p of people) {
    if (!p.role) continue;
    if (!byRole.has(p.role)) byRole.set(p.role, []);
    byRole.get(p.role).push(p);
  }
  const out = [];
  for (const [rid, members] of byRole) {
    for (const [sid, min] of d.roleReqs[rid] || []) {
      const targetLevel = Math.max(1, Math.min(5, Number(min) || 1));
      const targetCount = members.length;
      const current = members.filter((p) => levelOf(p, sid) >= targetLevel).length;
      if (current >= targetCount) continue; // 没缺口
      out.push({
        skill: sid,
        role: rid,
        targetLevel,
        targetCount,
        current,
        action: "培训",
        note: "",
      });
    }
  }
  out.sort((a, b) => b.targetCount - b.current - (a.targetCount - a.current) || a.skill.localeCompare(b.skill));
  return out;
}

/** 给计划补上实时进度：每个规划项的当前达标人数 / 是否达成；整体进度% */
export function planWithProgress(d, plan) {
  const people = scopePeople(d, plan.orgId || null);
  const items = (plan.items || []).map((it) => {
    const current = people.filter((p) => levelOf(p, it.skill) >= (it.targetLevel || 1)).length;
    const targetCount = Math.max(1, Number(it.targetCount) || 1);
    // state 是手改进度（未开始 / 进行中 / 已完成）；没填就按「当前达标人数」自动推
    const state = it.state || (current >= targetCount ? "已完成" : "进行中");
    return { ...it, targetCount, current, state, done: state === "已完成" || current >= targetCount };
  });
  const total = items.length;
  const doneCount = items.filter((x) => x.done).length;
  return { ...plan, items, totalCount: total, doneCount, progress: total ? Math.round((doneCount / total) * 100) : 0 };
}
