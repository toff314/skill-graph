<script setup>
import { computed, ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { skillOf } from "../helpers.js";
import { layoutGraph, nodeStyle } from "../graph.js";

const store = useAppStore();
const D = computed(() => store.data);
const canView = computed(() => ["hrbp", "coe", "admin"].includes(store.role));
const data = ref(null);
const loading = ref(false);

async function load() {
  loading.value = true;
  try {
    data.value = await api.teamStrategy();
  } catch (e) {
    store.toast(e.message || "加载失败", "error");
  } finally {
    loading.value = false;
  }
}

// 关系图（内置降级）+ 可选插件 neo4j：装了且配了地址后由服务端自动同步（store.data.neo4jSync 是最新一次结果）
const neo4jPlugin = computed(() => ((store.data && store.data.plugins) || []).find((p) => p.id === "neo4j" && p.installed));
const hasNeo4j = computed(() => !!neo4jPlugin.value);
const neo4jReady = computed(() => !!(neo4jPlugin.value && neo4jPlugin.value.configured && neo4jPlugin.value.configured.uri));
const neo4jSync = computed(() => store.data && store.data.neo4jSync);
const relations = ref(null);
async function loadRelations() {
  try {
    relations.value = await api.graphRelations();
  } catch {
    relations.value = null;
  }
}
const fmtTime = (iso) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
// 关系图数据（buildRelations：人—技能—项目—团队）→ 布局成 SVG 画出来
const relGraph = computed(() => {
  const r = relations.value;
  if (!r || !Array.isArray(r.nodes) || !r.nodes.length) return null;
  const nodes = r.nodes.map((n) => ({ ...n, label: n.type === "team" ? String(n.label || "").split("/").pop() : n.label }));
  const links = r.links.map((l) => ({ a: l.from, b: l.to }));
  return layoutGraph({ nodes, links }, 980, 560);
});
const relById = computed(() => Object.fromEntries(((relGraph.value && relGraph.value.nodes) || []).map((n) => [n.id, n])));
const relStyle = (n) => (n.type === "team" ? { r: 11, fill: "#94a3b8" } : nodeStyle(n, "global"));
onMounted(() => {
  if (canView.value) {
    load();
    loadRelations();
  }
});
</script>

<template>
  <div v-if="!canView" class="card">
    <h3>战略视角</h3>
  </div>
  <div v-else>
    <div class="card" style="margin-bottom: 14px">
      <h3>
        战略视角
        <button class="btn ghost small" :disabled="loading" @click="load">{{ loading ? "加载中…" : "刷新" }}</button>
      </h3>
    </div>

    <div v-if="data" class="grid-2">
      <div class="card">
        <h3>团队战力排行</h3>
        <table class="dict-table">
          <thead>
            <tr>
              <th>#</th>
              <th>团队</th>
              <th>人数</th>
              <th>总战力</th>
              <th>效率（人均）</th>
              <th>Top 技能</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(t, i) in data.teams" :key="t.id || t.team">
              <td>{{ i + 1 }}</td>
              <td>
                <span :style="{ paddingLeft: (t.depth || 0) * 16 + 'px' }"><b>{{ t.team }}</b></span>
                <span v-if="t.leader" class="small muted"> · 负责人 {{ t.leader }}</span>
              </td>
              <td>{{ t.members }}</td>
              <td>{{ t.strength }}</td>
              <td>{{ t.efficiency }}</td>
              <td class="small muted">{{ t.topSkills.map((x) => skillOf(D, x.skill).name + " " + x.score).join(" / ") || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="card">
        <h3>技能缺口</h3>
        <div v-if="!data.gaps.length" class="ok-box">没有缺口 ✓</div>
        <div v-for="(g, i) in data.gaps" :key="i" class="kv-row">
          <span class="k"><span class="tag">{{ g.team }}</span> {{ skillOf(D, g.skill).name }}</span>
          <span class="v small">需要 {{ g.need }} 分 / 团队最高 {{ g.best }}</span>
        </div>

        <h3 style="margin-top: 14px">单点风险</h3>
        <div v-if="!data.risks.length" class="ok-box">没有单点风险 ✓</div>
        <div v-for="r in data.risks" :key="r.skill" class="kv-row">
          <span class="k">{{ r.name }}</span>
          <span class="v small">唯一掌握：{{ r.holder }}</span>
        </div>
      </div>
    </div>

    <div class="card mt14" v-if="data">
      <h3>
        关系图（Neo4j 可选）
        <span class="hint" v-if="relations">节点 {{ relations.nodes.length }} · 关系 {{ relations.links.length }}</span>
        <RouterLink class="btn ghost small" to="/team?tab=graph">查看技能图谱 →</RouterLink>
      </h3>
      <p class="small muted" style="margin: 0" v-if="neo4jReady">
        <template v-if="neo4jSync && neo4jSync.ok">已自动同步到 Neo4j：{{ neo4jSync.nodes }} 节点 / {{ neo4jSync.links }} 关系（{{ fmtTime(neo4jSync.at) }}）</template>
        <template v-else-if="neo4jSync && neo4jSync.ok === false">自动同步失败：{{ neo4jSync.error }}（{{ fmtTime(neo4jSync.at) }}）</template>
        <template v-else>已配置 Neo4j：数据变化后自动同步</template>
      </p>
      <p class="small muted" style="margin: 0" v-else-if="hasNeo4j">neo4j 插件已装但未配地址（系统 → 插件 → Neo4j）；配好后数据变化会自动同步。</p>
      <p class="small muted" style="margin: 0" v-else>未安装 neo4j 插件：以上为内置关系数据，图谱见「团队 → 技能图谱」。</p>
      <div class="legend" style="margin: 8px 0" v-if="relGraph">
        人 <i style="background: #4f46e5"></i> 技能 <i style="background: #10b981"></i> 项目 <i style="background: #f59e0b"></i> 团队 <i style="background: #94a3b8"></i>
      </div>
      <div class="graph-wrap" v-if="relGraph">
        <svg class="graph-svg" viewBox="0 0 980 560">
          <template v-for="(l, i) in relGraph.links" :key="i">
            <line
              v-if="relById[l.a] && relById[l.b]"
              class="glink"
              :x1="relById[l.a].x"
              :y1="relById[l.a].y"
              :x2="relById[l.b].x"
              :y2="relById[l.b].y"
            />
          </template>
          <g v-for="n in relGraph.nodes" :key="n.id" class="gnode">
            <title>{{ n.type }} · {{ n.label }}</title>
            <circle :cx="n.x" :cy="n.y" :r="relStyle(n).r" :fill="relStyle(n).fill" />
            <text :x="n.x" :y="n.y + relStyle(n).r + 10" text-anchor="middle">{{ n.label }}</text>
          </g>
        </svg>
      </div>
    </div>
  </div>
</template>
