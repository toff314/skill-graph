import { createRouter, createWebHistory } from "vue-router";
import { useAppStore } from "./store.js";
import Login from "./views/Login.vue";
import Onboarding from "./views/Onboarding.vue";
import Overview from "./views/Overview.vue";
import ProfileHome from "./views/ProfileHome.vue";
import Team from "./views/Team.vue";
import Staffing from "./views/Staffing.vue";
import Performance from "./views/Performance.vue";
import JobsSkills from "./views/JobsSkills.vue";
import System from "./views/System.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", component: Login, meta: { title: "登录", public: true } },
    { path: "/onboarding", component: Onboarding, meta: { title: "初始化问卷" } },
    { path: "/", redirect: "/overview" },
    { path: "/overview", component: Overview, meta: { title: "概览" } },
    { path: "/profile", component: ProfileHome, meta: { title: "我的档案" } },
    { path: "/team", component: Team, meta: { title: "团队" } },
    { path: "/staffing", component: Staffing, meta: { title: "排兵布阵" } },
    { path: "/performance", component: Performance, meta: { title: "绩效闭环" } },
    { path: "/jobs", component: JobsSkills, meta: { title: "职位与技能" } },
    { path: "/system", component: System, meta: { title: "系统" } },
    // 旧路由 → 新页面（带 tab）
    { path: "/heatmap", redirect: { path: "/team", query: { tab: "heatmap" } } },
    { path: "/graph", redirect: { path: "/team", query: { tab: "graph" } } },
    { path: "/dictionary", redirect: { path: "/jobs", query: { tab: "dictionary" } } },
    { path: "/grade", redirect: { path: "/jobs", query: { tab: "grade" } } },
    { path: "/interest", redirect: { path: "/profile", query: { tab: "interest" } } },
    { path: "/plugins", redirect: { path: "/system", query: { tab: "plugins" } } },
    { path: "/audit", redirect: { path: "/system", query: { tab: "audit" } } },
    { path: "/:pathMatch(.*)*", redirect: "/overview" },
  ],
});

// 路由守卫：未登录 → /login；首次登录（普通用户没档案）→ /onboarding；再按角色 pages 限制
router.beforeEach(async (to) => {
  const store = useAppStore();
  if (to.meta.public) return true;
  if (!store.token) return { path: "/login" };
  if (!store.data) await store.load();
  if (!store.data) return { path: "/login" };
  const me = store.data.me;
  if (!me) return { path: "/login" };

  // 只有普通员工（employee）首次登录必须填问卷；主管 / HRBP / COE / 管理员不强制
  const needOnboarding = me.role === "employee" && !me.personId;
  if (needOnboarding) return to.path === "/onboarding" ? true : { path: "/onboarding", replace: true };
  if (to.path === "/onboarding") return { path: "/", replace: true };

  const roleDef = (store.data.rbacRoles || []).find((r) => r.id === me.role);
  const allowed = (roleDef && roleDef.pages) || ["overview"];
  const page = (to.path || "/").replace(/^\//, "") || "overview";
  if (!allowed.includes(page)) return { path: "/" + allowed[0], replace: true };
  return true;
});

export default router;
