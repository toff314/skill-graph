<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import Profile from "./Profile.vue";
import Interest from "./Interest.vue";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

// 插件驱动：没装 onet 不显示「职业兴趣」
const hasOnet = computed(() => (((store.data && store.data.plugins) || []).some((p) => p.id === "onet" && p.installed)));
const TABS = computed(() => [["profile", "技能档案"], ...(hasOnet.value ? [["interest", "职业兴趣"]] : [])]);
const tab = computed({
  get: () => (hasOnet.value && route.query.tab === "interest" ? "interest" : "profile"),
  set: (v) => router.replace({ path: "/profile", query: { ...route.query, tab: v } }),
});
</script>

<template>
  <div>
    <div class="tabs">
      <button v-for="[k, n] in TABS" :key="k" class="tab-btn" :class="{ active: tab === k }" @click="tab = k">{{ n }}</button>
    </div>
    <Profile v-if="tab === 'profile'" />
    <Interest v-else />
  </div>
</template>
