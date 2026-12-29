/**
 * 排兵布阵的确定性规则：技能匹配度、负荷惩罚、缺口、一键推荐。
 * 服务端与前端共用同一套公式（服务端 API 为准）。
 */
export function levelOf(person, sid) {
  return (person.skills && person.skills[sid] && person.skills[sid].level) || 0;
}

export function matchPerson(person, needs) {
  let total = 0;
  let got = 0;
  const detail = [];
  for (const n of needs) {
    const have = levelOf(person, n.skill);
    total += n.count;
    got += Math.min(1, have / n.min) * n.count;
    detail.push({ skill: n.skill, need: n.min, have, ok: have >= n.min });
  }
  const match = total ? Math.round((got / total) * 100) : 0;
  const penalty = person.load > 80 ? Math.round((person.load - 80) * 0.5) : 0;
  return { match, penalty, score: Math.max(0, match - penalty), detail };
}

export function rankCandidates(people, needs) {
  return people
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      title: p.title || "",
      load: p.load,
      ...matchPerson(p, needs),
    }))
    .sort((a, b) => b.score - a.score || a.load - b.load || a.id.localeCompare(b.id));
}

export function computeGaps(needs, teamPeople) {
  return needs
    .map((n) => {
      const have = teamPeople.filter((p) => levelOf(p, n.skill) >= n.min).length;
      return { ...n, have, missing: Math.max(0, n.count - have) };
    })
    .filter((x) => x.missing > 0);
}

export function autoPick(people, needs, selectedIds = []) {
  const chosen = new Set(selectedIds);
  const byId = new Map(people.map((p) => [p.id, p]));
  for (const n of needs) {
    let needed =
      n.count -
      [...chosen].filter((id) => {
        const p = byId.get(id);
        return p && levelOf(p, n.skill) >= n.min;
      }).length;
    if (needed <= 0) continue;
    const cands = people
      .filter((p) => !chosen.has(p.id) && levelOf(p, n.skill) >= n.min)
      .sort((a, b) => a.load - b.load || a.id.localeCompare(b.id));
    for (const c of cands) {
      if (needed <= 0) break;
      chosen.add(c.id);
      needed--;
    }
  }
  return [...chosen];
}
