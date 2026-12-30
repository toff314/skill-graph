<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import Heatmap from "./Heatmap.vue";
import Graph from "./Graph.vue";
import Strategy from "./Strategy.vue";
import Review from "./Review.vue";

const route = useRoute();
const router = useRouter();
const TABS = [
  ["heatmap", "技能地图"],
  ["graph", "技能图谱"],
  ["strategy", "战略视角"],
  ["review", "技能审核"],
];
const tab = computed({
  get: () => (TABS.some(([k]) => k === route.query.tab) ? route.query.tab : "heatmap"),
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
    <Review v-else />
  </div>
</template>
