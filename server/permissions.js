/**
 * 最小 RBAC：前端用 X-Role 头切换身份（演示环境无登录），服务端强制校验权限。
 * portal: 用户端 / 管理端；pages: 该角色可见的页面（前端导航 + 路由守卫使用）。
 */
export const ROLE_DEFS = [
  {
    id: "admin",
    name: "管理员",
    portal: "管理端",
    desc: "全局管理：数据重置、审计日志、所有写操作",
    perms: ["*"],
    pages: ["overview", "profile", "heatmap", "graph", "staffing", "performance", "dictionary", "audit", "grade", "interest", "plugins"],
  },
  {
    id: "manager",
    name: "主管 / 项目负责人",
    portal: "管理端",
    desc: "排兵布阵（项目 / 技能需求 / 组队 / AI 拆解）+ 绩效闭环（过程管理、复盘）",
    perms: ["project:write", "perf:write", "suggest:confirm"],
    pages: ["overview", "profile", "heatmap", "graph", "staffing", "performance", "grade", "interest", "plugins"],
  },
  {
    id: "hrbp",
    name: "HRBP",
    portal: "管理端",
    desc: "绩效过程与复盘、团队看板；可确认技能证据；维护岗位技能矩阵",
    perms: ["perf:write", "suggest:confirm", "role:write"],
    pages: ["overview", "heatmap", "graph", "profile", "performance", "grade", "interest", "plugins"],
  },
  {
    id: "coe",
    name: "COE / HR",
    portal: "管理端",
    desc: "技能词典与岗位技能标准治理（技能 CRUD、人员技能等级、岗位技能矩阵）+ 审计日志",
    perms: ["skill:write", "people:write", "role:write", "audit:read"],
    pages: ["overview", "dictionary", "profile", "heatmap", "graph", "grade", "interest", "plugins", "audit"],
  },
  {
    id: "employee",
    name: "员工",
    portal: "用户端",
    desc: "看自己的技能档案 / 证据 / 绩效；只读团队地图与图谱（同事只见技能标签）；确认自己的 AI 证据 + 绩效过程记录 / 复盘",
    perms: ["suggest:confirm", "perf:write"],
    pages: ["profile", "overview", "heatmap", "graph", "performance", "grade", "interest", "plugins"],
  },
];

export function can(roleId, perm) {
  const role = ROLE_DEFS.find((r) => r.id === roleId) || ROLE_DEFS[0];
  return role.perms.includes("*") || role.perms.includes(perm);
}

export function canSee(roleId, page) {
  const role = ROLE_DEFS.find((r) => r.id === roleId) || ROLE_DEFS[0];
  return (role.pages || []).includes(page);
}
