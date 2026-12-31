/**
 * 按角色裁剪 `GET /api/bootstrap` 中的人员数据（数据可见性分级）。
 *
 * 规则（对应需求「隐私与合规」）：
 * - 本人（登录用户关联的 personId）：全量
 * - admin / coe / hrbp（HR 系列）：全量
 * - manager（直接主管）：别人只保留「技能（等级 + 状态）+ 负荷」
 * - employee（同事）：别人只保留「技能标签（等级 + 状态）」
 *   （不含 ev 证据原文 / 负荷 / 职级 / 邮箱 / 简历 / 测评）
 *
 * `projects`（参与的项目 id）保留：技能图谱「人—项目」边需要（全员可见）。
 */
export const FULL_PEOPLE_ROLES = new Set(["admin", "coe", "hrbp"]);

/** 某组织节点 + 所有下级组织的 id 集合 */
export function orgSubtreeIds(d, orgId) {
  const out = new Set([orgId]);
  const walk = (id) => {
    for (const o of d.orgs || []) {
      if (o.parentId === id && !out.has(o.id)) {
        out.add(o.id);
        walk(o.id);
      }
    }
  };
  walk(orgId);
  return out;
}

/** 主管（manager）按组织子树确定可见范围：返回成员 id 集合；没关联成员/没组织 → null（不限制） */
export function orgScopePeople(d, personId) {
  if (!personId) return null;
  const p = (d.people || []).find((x) => x.id === personId);
  if (!p || !p.orgId) return null;
  const ids = orgSubtreeIds(d, p.orgId);
  return new Set((d.people || []).filter((x) => x.orgId && ids.has(x.orgId)).map((x) => x.id));
}

/** 已归档账号关联的成员档案不在任何列表 / 榜单 / 匹配里显示（数据保留，恢复账号后回来） */
export function activePeople(d) {
  const archived = new Set((d.users || []).filter((u) => u.archived && u.personId).map((u) => u.personId));
  if (!archived.size) return d.people || [];
  return (d.people || []).filter((p) => !archived.has(p.id));
}

function stripCreds(p) {
  if (!p || !p.creds) return p;
  const { creds, ...rest } = p;
  return rest;
}

export function peopleForRole(people, roleId, selfPersonId) {
  const list = people || [];
  if (FULL_PEOPLE_ROLES.has(roleId)) {
    return list.map((p) => (selfPersonId && p.id === selfPersonId ? p : stripCreds(p)));
  }
  return list.map((p) => {
    if (selfPersonId && p.id === selfPersonId) return p;
    const out = { id: p.id, name: p.name, role: p.role, title: p.title, projects: p.projects || [] };
    if (roleId === "manager") {
      out.load = p.load;
      out.aspirations = p.aspirations || {};
    }
    const skills = {};
    for (const [sid, s] of Object.entries(p.skills || {})) {
      skills[sid] = { level: s.level, status: s.status };
    }
    out.skills = skills;
    return out;
  });
}
