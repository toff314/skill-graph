import { createRouter, createWebHistory } from "vue-router";
import { useAppStore } from "./store.js";
import Overview from "./views/Overview.vue";
import Profile from "./views/Profile.vue";
import Heatmap from "./views/Heatmap.vue";
import Graph from "./views/Graph.vue";
import Staffing from "./views/Staffing.vue";
import Performance from "./views/Performance.vue";
import Dictionary from "./views/Dictionary.vue";
import Audit from "./views/Audit.vue";
import GradeStd from "./views/GradeStd.vue";
import Interest from "./views/Interest.vue";
import Plugins from "./views/Plugins.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/overview" },
    { path: "/overview", component: Overview, meta: { title: "概览" } },
    { path: "/profile", component: Profile, meta: { title: "我的技能档案" } },
    { path: "/heatmap", component: Heatmap, meta: { title: "团队技能地图" } },
    { path: "/graph", component: Graph, meta: { title: "技能图谱" } },
    { path: "/staffing", component: Staffing, meta: { title: "排兵布阵" } },
    { path: "/performance", component: Performance, meta: { title: "绩效闭环" } },
    { path: "/dictionary", component: Dictionary, meta: { title: "技能词典" } },
    { path: "/grade", component: GradeStd, meta: { title: "任职资格" } },
    { path: "/interest", component: Interest, meta: { title: "职业兴趣测评" } },
    { path: "/plugins", component: Plugins, meta: { title: "插件" } },
    { path: "/audit", component: Audit, meta: { title: "审计日志" } },
    { path: "/:pathMatch(.*)*", redirect: "/overview" },
  ],
});

// 路由级权限：按角色 pages 限制可访问页面；越权跳到该角色首页
router.beforeEach(async (to) => {
  const store = useAppStore();
  if (!store.data) await store.load();
  const role = ((store.data && store.data.rbacRoles) || []).find((r) => r.id === store.role);
  const allowed = (role && role.pages) || ["overview"];
  const page = (to.path || "/").replace(/^\//, "") || "overview";
  if (!allowed.includes(page)) {
    return { path: "/" + allowed[0], replace: true };
  }
  return true;
});

export default router;
