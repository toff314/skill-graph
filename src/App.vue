<script setup>
import { computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "./store.js";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

const nav = [
  ["overview", "◈", "概览"],
  ["profile", "◉", "我的技能档案"],
  ["heatmap", "▦", "团队技能地图"],
  ["graph", "✦", "技能图谱"],
  ["staffing", "⚑", "排兵布阵"],
  ["performance", "⟳", "绩效闭环"],
  ["dictionary", "☰", "技能词典"],
  ["grade", "▤", "任职资格"],
  ["interest", "◐", "职业兴趣测评"],
  ["plugins", "⚙", "插件"],
  ["audit", "≡", "审计日志"],
];

const roleDef = computed(() => ((store.data && store.data.rbacRoles) || []).find((r) => r.id === store.role) || null);
const unitLabel = computed(() => (store.data && store.data.meta ? store.data.meta.unitShort || "" : ""));
const allowed = computed(() => (roleDef.value && roleDef.value.pages) || ["overview"]);
const navItems = computed(() => {
  const order = allowed.value;
  return nav.filter(([r]) => order.includes(r)).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
});

onMounted(() => {
  if (!store.data) store.load();
});

watch(
  [() => store.data, () => store.role],
  () => {
    if (!store.data) return;
    const cur = (route.path || "/").replace(/^\//, "") || "overview";
    if (!allowed.value.includes(cur)) router.replace("/" + allowed.value[0]);
  }
);
</script>

<template>
  <div class="app">
    <aside class="sidebar">
      <div class="brand">
        <div class="logo">SG</div>
        <div><b>SkillGraph</b><span>技能图谱 · {{ unitLabel }}</span></div>
      </div>
      <nav id="nav">
        <RouterLink
          v-for="[r, icon, name] in navItems"
          :key="r"
          :to="'/' + r"
          class="nav-item"
          active-class="active"
        >
          <span class="ni">{{ icon }}</span>{{ name }}
        </RouterLink>
      </nav>
      <div class="side-foot">
        <div class="role-box">
          当前角色
          <span class="badge info" style="margin-left: 4px">{{ roleDef ? roleDef.portal : "" }}</span>
          <select :value="store.role" @change="store.setRole($event.target.value)">
            <option v-for="r in (store.data && store.data.rbacRoles) || []" :key="r.id" :value="r.id">
              {{ r.name }} · {{ r.portal }}
            </option>
          </select>
          <div class="role-note" style="margin-top: 4px">{{ roleDef ? roleDef.desc : "" }}</div>
        </div>
        <div class="role-note" style="margin-top: 8px">SkillGraph v2.0 · 生产版</div>
      </div>
    </aside>

    <main id="view">
      <div v-if="store.loading" class="card">加载中…</div>
      <div v-else-if="store.error" class="card">
        <h3>加载失败</h3>
        <p class="small muted">{{ store.error }}</p>
        <button class="btn" @click="store.load()">重试</button>
      </div>
      <RouterView v-else />
    </main>

    <div class="toast-wrap">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.text }}</div>
    </div>
  </div>
</template>
