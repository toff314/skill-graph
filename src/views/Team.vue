<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import Heatmap from "./Heatmap.vue";
import Graph from "./Graph.vue";
import Strategy from "./Strategy.vue";
import Review from "./Review.vue";
import StrategyPlan from "./StrategyPlan.vue";

const store = useAppStore();
const route = useRoute();
const router = useRouter();
// 角色区分：战略视角 = HRBP / COE / 管理员；技能审核 = 主管 / HRBP / COE / 管理员
const TABS = computed(() => {
  const r = ((store.data && store.data.rbacRoles) || []).find((x) => x.id === store.role);
  const perms = (r && r.perms) || [];
  const isAdmin = perms.includes("*");
  const canStrategy = isAdmin || store.role === "hrbp" || store.role === "coe";
  const canReview = isAdmin || ["manager", "hrbp", "coe"].includes(store.role);
  return [
    ["heatmap", "技能地图"],
    ["graph", "技能图谱"],
    ...(canStrategy ? [["strategy", "战略视角"]] : []),
    ...(canStrategy ? [["plan", "战略规划"]] : []),
    ...(canReview ? [["review", "技能审核"]] : []),
  ];
});
const tab = computed({
  get: () => (TABS.value.some(([k]) => k === route.query.tab) ? route.query.tab : "heatmap"),
  set: (v) => router.replace({ path: "/team", query: { ...route.query, tab: v } }),
});
</script>

<template>
  <div>
    <div class="tabs">
      <button v-for="[k, n] in TABS" :key="k" class="tab-btn" :class="{ active: tab === k }" @click="tab = k">{{ n }}</button>
    </div>
    <Heatmap v-if="tab === 'heatmap'" />
    <Graph v-else-if="tab === 'graph'" />
    <Strategy v-else-if="tab === 'strategy'" />
    <StrategyPlan v-else-if="tab === 'plan'" />
    <Review v-else />
  </div>
</template>
