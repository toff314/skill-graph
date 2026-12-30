/**
 * 最小 RBAC：角色来自登录账号（server/auth.js），服务端强制校验权限。
 * portal: 用户端 / 管理端；pages: 该角色可见的页面（前端导航 + 路由守卫使用）。
 */
export const ROLE_DEFS = [
  {
    id: "admin",
    name: "管理员",
    portal: "管理端",
    perms: ["*"],
    pages: ["overview", "profile", "team", "staffing", "performance", "jobs", "system"],
  },
  {
    id: "manager",
    name: "主管 / 项目负责人",
    portal: "管理端",
    perms: ["project:write", "perf:write", "suggest:confirm"],
    pages: ["overview", "profile", "team", "staffing", "performance", "jobs"],
  },
  {
    id: "hrbp",
    name: "HRBP",
    portal: "管理端",
    perms: ["perf:write", "suggest:confirm", "role:write"],
    pages: ["overview", "profile", "team", "performance", "jobs", "system"],
  },
  {
    id: "coe",
    name: "COE / HR",
    portal: "管理端",
    perms: ["skill:write", "people:write", "role:write", "audit:read"],
    pages: ["overview", "profile", "team", "jobs", "system"],
  },
  {
    id: "employee",
    name: "员工",
    portal: "用户端",
    perms: ["suggest:confirm", "perf:write"],
    pages: ["profile", "overview", "team", "performance", "jobs"],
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
