<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import Jobs from "./Jobs.vue";
import Dictionary from "./Dictionary.vue";
import GradeStd from "./GradeStd.vue";
import Jd from "./Jd.vue";
import Onet from "./Onet.vue";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

const perms = computed(() => {
  const r = ((store.data && store.data.rbacRoles) || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canSkill = computed(() => perms.value.includes("*") || perms.value.includes("skill:write"));
// 插件驱动显示：没装 boss 不显示 JD 洞察；没装 grade 不显示任职资格
const hasPlugin = (id) => (((store.data && store.data.plugins) || []).some((p) => p.id === id && p.installed));
const TABS = computed(() => [
  ["jobs", "岗位"],
  ...(hasPlugin("boss") ? [["jd", "JD 洞察"]] : []),
  ...(canSkill.value ? [["dictionary", "技能词典"]] : []),
  ...(hasPlugin("grade") ? [["grade", "任职资格"]] : []),
  ...(hasPlugin("onet") ? [["onet", "O*NET 基准"]] : []),
]);
const tab = computed({
  get: () => (TABS.value.some(([k]) => k === route.query.tab) ? route.query.tab : "jobs"),
  set: (v) => router.replace({ path: "/jobs", query: { ...route.query, tab: v } }),
});
</script>

<template>
  <div>
    <div class="tabs">
      <button v-for="[k, n] in TABS" :key="k" class="tab-btn" :class="{ active: tab === k }" @click="tab = k">{{ n }}</button>
    </div>
    <Jobs v-if="tab === 'jobs'" />
    <Jd v-else-if="tab === 'jd'" />
    <Dictionary v-else-if="tab === 'dictionary'" />
    <Onet v-else-if="tab === 'onet'" />
    <GradeStd v-else />
  </div>
</template>
