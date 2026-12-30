<script setup>
import { computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAppStore } from "./store.js";

const store = useAppStore();
const route = useRoute();
const router = useRouter();

const nav = [
  ["overview", "◈", "概览"],
  ["profile", "◉", "我的档案"],
  ["team", "▦", "团队"],
  ["staffing", "⚑", "排兵布阵"],
  ["performance", "⟳", "绩效闭环"],
  ["jobs", "▤", "职位与技能"],
  ["system", "⚙", "系统"],
];

const isPlain = computed(() => ["/login", "/onboarding"].includes(route.path));
const me = computed(() => (store.data && store.data.me) || null);
const roleDef = computed(() => ((store.data && store.data.rbacRoles) || []).find((r) => r.id === store.role) || null);
const unitLabel = computed(() => (store.data && store.data.meta ? store.data.meta.unitShort || "" : ""));
const allowed = computed(() => (roleDef.value && roleDef.value.pages) || ["overview"]);
const navItems = computed(() => {
  const order = allowed.value;
  return nav.filter(([r]) => order.includes(r)).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
});

onMounted(() => {
  if (store.token && !store.data) store.load();
});

watch(
  [() => store.data, () => store.role, () => route.path],
  () => {
    if (isPlain.value || !store.data) return;
    const cur = (route.path || "/").replace(/^\//, "") || "overview";
    if (!allowed.value.includes(cur)) router.replace("/" + allowed.value[0]);
  }
);

async function doLogout() {
  await store.logout();
  router.replace("/login");
}
</script>

<template>
  <div v-if="isPlain" class="plain-page">
    <RouterView />
    <div class="toast-wrap">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.text }}</div>
    </div>
  </div>

  <div v-else class="app">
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
          当前用户
          <span class="badge info" style="margin-left: 4px">{{ roleDef ? roleDef.portal : "" }}</span>
          <div style="margin-top: 4px">
            <b>{{ me ? me.username : "" }}</b>
            <span class="small muted"> · {{ roleDef ? roleDef.name : store.role }}</span>
          </div>
          <div class="role-note" style="margin-top: 4px">{{ roleDef ? roleDef.desc : "" }}</div>
          <button class="btn small" style="margin-top: 8px; width: 100%" @click="doLogout">退出登录</button>
        </div>
        <div class="role-note" style="margin-top: 8px">SkillGraph v2.0 · 生产版</div>
      </div>
    </aside>

    <main id="view">
      <!-- 只在「没有数据」时用整页加载占位；已有数据时刷新数据不卸载 RouterView，否则页面局部状态（AI 拆解结果、选中项目等）会被清掉 -->
      <div v-if="!store.data && store.loading" class="card">加载中…</div>
      <div v-else-if="!store.data && store.error" class="card">
        <h3>加载失败</h3>
        <p class="small muted">{{ store.error }}</p>
        <button class="btn" @click="store.load()">重试</button>
      </div>
      <div v-else-if="!store.data" class="card">
        <h3>未登录</h3>
        <p class="small muted">请先登录。</p>
        <RouterLink class="btn primary small" to="/login">去登录</RouterLink>
      </div>
      <RouterView v-else />
    </main>

    <div class="toast-wrap">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.text }}</div>
    </div>
  </div>
</template>
