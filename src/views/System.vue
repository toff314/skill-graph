<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import Plugins from "./Plugins.vue";
import Audit from "./Audit.vue";
import LlmConfig from "./LlmConfig.vue";
import Users from "./Users.vue";
import OrgTree from "./OrgTree.vue";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

const perms = computed(() => {
  const r = ((store.data && store.data.rbacRoles) || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canAudit = computed(() => perms.value.includes("*") || perms.value.includes("audit:read"));
const isAdmin = computed(() => perms.value.includes("*"));
const canPeople = computed(() => perms.value.includes("*") || perms.value.includes("people:write") || perms.value.includes("role:write")); // admin / COE / HRBP
const TABS = computed(() => [
  ...(isAdmin.value ? [["plugins", "插件"]] : []),
  ...(isAdmin.value ? [["llm", "模型配置"]] : []),
  ...(isAdmin.value ? [["users", "账号管理"]] : []),
  ...(canPeople.value ? [["org", "组织架构"]] : []),
  ...(canAudit.value ? [["audit", "审计日志"]] : []),
]);
const tab = computed({
  get: () => (TABS.value.some(([k]) => k === route.query.tab) ? route.query.tab : (TABS.value[0] || ["plugins"])[0]),
  set: (v) => router.replace({ path: "/system", query: { ...route.query, tab: v } }),
});
</script>

<template>
  <div>
    <div class="tabs">
      <button v-for="[k, n] in TABS" :key="k" class="tab-btn" :class="{ active: tab === k }" @click="tab = k">{{ n }}</button>
    </div>
    <Plugins v-if="tab === 'plugins'" />
    <LlmConfig v-else-if="tab === 'llm'" />
    <Users v-else-if="tab === 'users'" />
    <OrgTree v-else-if="tab === 'org'" />
    <Audit v-else />
  </div>
</template>
