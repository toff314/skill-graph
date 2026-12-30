<script setup>
import { computed, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { skillOf, levelOf, roleName } from "../helpers.js";
import { buildGraph, layoutGraph, nodeStyle } from "../graph.js";

const store = useAppStore();
const D = computed(() => store.data);

const mode = ref("mine");
const selected = ref(null);
const qa = ref("");
const qb = ref("");
// 默认取当前词典的前两个技能（不再写死 SEC04/SEC01 这类旧 id）
watch(
  () => D.value.skills,
  (list) => {
    if (!list || !list.length) return;
    if (!list.some((s) => s.id === qa.value)) qa.value = list[0].id;
    if (!list.some((s) => s.id === qb.value)) qb.value = (list[1] || list[0]).id;
  },
  { immediate: true }
);
const maxLoad = ref(80);

const meId = computed(() => (D.value.me && D.value.me.personId) || "");
const graph = computed(() => {
  if (!D.value.people.length) return { nodes: [], links: [] };
  const pid = meId.value || D.value.people[0].id;
  return layoutGraph(buildGraph(D.value, mode.value, pid), 980, 560);
});
const byId = computed(() => Object.fromEntries(graph.value.nodes.map((n) => [n.id, n])));

const linksSvg = computed(() =>
  graph.value.links
    .map((l) => {
      const a = byId.value[l.a];
      const b = byId.value[l.b];
      if (!a || !b) return null;
      const hl = selected.value && (l.a === selected.value || l.b === selected.value) ? " hl" : "";
      return { key: l.a + ">" + l.b, cls: "glink" + hl, x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1) };
    })
    .filter(Boolean)
);

const side = computed(() => {
  const n = selected.value ? byId.value[selected.value] : null;
  if (!n) return null;
  if (n.type === "person") {
    const p = D.value.people.find((x) => x.id === n.pid);
    return { type: "person", p };
  }
  if (n.type === "skill") {
    const sk = skillOf(D.value, n.sid);
    const owners = D.value.people.filter((p) => levelOf(p, n.sid) > 0).sort((a, b) => levelOf(b, n.sid) - levelOf(a, n.sid));
    return { type: "skill", sk, owners };
  }
  const pr = D.value.projects.find((x) => x.id === n.pid);
  return { type: "project", pr };
});

const hit = computed(() => D.value.people.filter((p) => levelOf(p, qa.value) > 0 && levelOf(p, qb.value) > 0 && (p.load == null || p.load <= maxLoad.value)));

function switchMode(m) {
  mode.value = m;
  selected.value = null;
}
</script>

<template>
  <div>
    <div class="page-head">
      <div><h1>技能图谱</h1><p class="sub">知识图谱模型：人 — 技能 — 项目（— 岗位）· 前端力导向可视化</p></div>
    </div>

    <div class="card">
      <div class="toolbar">
        <div class="seg">
          <button :class="{ on: mode === 'mine' }" @click="switchMode('mine')">我的图谱</button>
          <button :class="{ on: mode === 'global' }" @click="switchMode('global')">全局图谱</button>
        </div>
        <span class="small muted">节点 {{ graph.nodes.length }} · 关系 {{ graph.links.length }} · 点击节点看详情</span>
        <span class="spacer"></span>
        <span class="legend">人 <i style="background: #4f46e5"></i> 技能 <i style="background: #10b981"></i> 项目 <i style="background: #f59e0b"></i></span>
      </div>
      <div class="graph-wrap">
        <svg class="graph-svg" viewBox="0 0 980 560">
          <line v-for="l in linksSvg" :key="l.key" :class="l.cls" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" />
          <g
            v-for="n in graph.nodes"
            :key="n.id"
            class="gnode"
            :class="{ sel: selected === n.id }"
            @click="selected = n.id"
          >
            <title>{{ n.label }}</title>
            <circle :cx="n.x" :cy="n.y" :r="nodeStyle(n, mode).r" :fill="nodeStyle(n, mode).fill" />
            <text :x="n.x" :y="n.y + nodeStyle(n, mode).r + 11" text-anchor="middle">{{ n.label }}</text>
          </g>
        </svg>
      </div>
    </div>

    <div class="grid-2 even mt14">
      <div class="card graph-side">
        <template v-if="!side">
          <p class="empty">点击图中的节点查看详情（人 / 技能 / 项目）</p>
        </template>
        <template v-else-if="side.type === 'person'">
          <h3>人物 · {{ side.p.name }}</h3>
          <div class="kv"><span>角色</span><b>{{ roleName(D, side.p.role) }}</b></div>
          <div class="kv"><span>当前负荷</span><b>{{ side.p.load != null ? side.p.load + "%" : "—" }}</b></div>
          <div class="kv"><span>技能数</span><b>{{ Object.keys(side.p.skills || {}).length }}</b></div>
          <div class="mt14"><RouterLink class="btn primary small" to="/profile">查看技能档案 →</RouterLink></div>
        </template>
        <template v-else-if="side.type === 'skill'">
          <h3>技能 · {{ side.sk.name }}</h3>
          <div class="kv"><span>类别</span><b>{{ side.sk.cat }}</b></div>
          <div class="small muted" style="margin: 4px 0 8px">{{ side.sk.def }}</div>
          <div class="kv"><span>拥有者</span><b>{{ side.owners.length }} 人</b></div>
          <div style="margin-top: 6px">
            <span v-for="p in side.owners.slice(0, 6)" :key="p.id" class="tag" style="margin: 2px 3px 2px 0">{{ p.name }} L{{ levelOf(p, side.sk.id) }}</span>
          </div>
        </template>
        <template v-else>
          <h3>项目 · {{ side.pr.name }}</h3>
          <div class="kv"><span>状态</span><b>{{ side.pr.status }}</b></div>
          <div class="small muted" style="margin-top: 4px">技能需求：</div>
          <div>
            <span v-for="x in side.pr.need" :key="x.skill" class="tag" style="margin: 2px 3px 2px 0">
              {{ skillOf(D, x.skill).name }} ≥ L{{ x.min }} × {{ x.count }}
            </span>
          </div>
        </template>
      </div>

      <div class="card">
        <h3>多跳查询 <span class="hint">会 A 且会 B，且当前负荷 ≤ 阈值</span></h3>
        <div class="query-row">
          <select v-model="qa">
            <option v-for="s in D.skills" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
          <span class="muted">且</span>
          <select v-model="qb">
            <option v-for="s in D.skills" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
          <span class="muted">负荷 ≤ <b>{{ maxLoad }}%</b></span>
          <input v-model.number="maxLoad" type="range" min="50" max="100" step="5" />
        </div>
        <div class="query-res">
          <b>{{ hit.length }}</b> 人命中：
          <template v-if="hit.length">
            <span v-for="p in hit" :key="p.id" class="qm">
              {{ p.name }}
              <small>{{ skillOf(D, qa).name }} L{{ levelOf(p, qa) }} · {{ skillOf(D, qb).name }} L{{ levelOf(p, qb) }} · 负荷 {{ p.load != null ? p.load + "%" : "—" }}</small>
            </span>
          </template>
          <span v-else class="muted">没有命中（试试放宽负荷阈值）</span>
        </div>
      </div>
    </div>
  </div>
</template>
