<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import Profile from "./Profile.vue";
import Interest from "./Interest.vue";

const route = useRoute();
const router = useRouter();
const TABS = [
  ["profile", "技能档案"],
  ["interest", "职业兴趣"],
];
const tab = computed({
  get: () => (route.query.tab === "interest" ? "interest" : "profile"),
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
