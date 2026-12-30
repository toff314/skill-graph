export const STATUS_TXT = { verified: "已认证", pending: "待确认", self: "自评" };
export const STATUS_CLS = { verified: "ok", pending: "warn", self: "info" };

export const CAT_COLOR = {
  "云安全": "#ef4444",
  "后端": "#3b82f6",
  "前端": "#8b5cf6",
  "测试": "#10b981",
  "运维交付": "#f59e0b",
  "产品/项目管理": "#ec4899",
  "通用能力": "#64748b",
};

/** 组织层级路径：父 → 子（"产研中心 / 云安全 BU / 云安全"） */
export function orgPath(orgs, id, sep = " / ") {
  const byId = new Map((orgs || []).map((o) => [o.id, o]));
  const parts = [];
  const seen = new Set();
  let cur = id ? byId.get(id) : null;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    parts.unshift(cur.name || cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : null;
  }
  return parts.join(sep);
}

/** 组织下拉选项（按层级路径排序，同名组织可通过路径区分） */
export function orgOptions(orgs, sep = " / ") {
  return (orgs || [])
    .map((o) => ({ id: o.id, label: orgPath(orgs, o.id, sep) || o.name || o.id }))
    .sort((a, b) => a.label.localeCompare(b.label, "zh"));
}

/** 组织树形下拉：按 parentId 先序展开，子级用缩进（同「系统 → 组织架构」的上级选择） */
export function orgTreeOptions(orgs) {
  const out = [];
  const seen = new Set();
  const walk = (pid, depth) => {
    (orgs || [])
      .filter((o) => (o.parentId || null) === pid)
      .sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)))
      .forEach((o) => {
        if (seen.has(o.id)) return;
        seen.add(o.id);
        out.push({ id: o.id, name: o.name, depth, label: `${"　".repeat(depth)}${o.name}` });
        walk(o.id, depth + 1);
      });
  };
  walk(null, 0);
  for (const o of orgs || []) if (!seen.has(o.id)) out.push({ id: o.id, name: o.name, depth: 0, label: o.name });
  return out;
}

export function roleName(data, id) {
  return (data.roles.find((r) => r.id === id) || {}).name || id;
}

export function skillOf(data, id) {
  return data.skills.find((s) => s.id === id) || { id, name: id, cat: "", def: "", src: [] };
}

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

export function computeGaps(needs, teamPeople) {
  return needs
    .map((n) => {
      const have = teamPeople.filter((p) => levelOf(p, n.skill) >= n.min).length;
      return { ...n, have, missing: Math.max(0, n.count - have) };
    })
    .filter((x) => x.missing > 0);
}

export function heatColor(l) {
  return ["#eef2f7", "#e0e7ff", "#c7d2fe", "#a5b4fc", "#818cf8", "#4f46e5"][l] || "#eef2f7";
}

export function fmtDate(d) {
  if (!d) return "";
  return String(d).slice(0, 10);
}
