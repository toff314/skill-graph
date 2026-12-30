<script setup>
import { computed, ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { skillOf } from "../helpers.js";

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

// 关系图（内置降级） + 可选插件 neo4j 同步
const hasNeo4j = computed(() => ((store.data && store.data.plugins) || []).some((p) => p.id === "neo4j" && p.installed));
const relations = ref(null);
const syncing = ref(false);
async function loadRelations() {
  try {
    relations.value = await api.graphRelations();
  } catch {
    relations.value = null;
  }
}
async function syncNeo4j() {
  syncing.value = true;
  try {
    const out = await store.run(() => api.neo4jSync());
    if (out) store.toast(`已同步到 Neo4j：${out.nodes} 节点 / ${out.links} 关系`, "ok");
  } catch (e) {
    store.toast(e.message || "同步失败", "error");
  } finally {
    syncing.value = false;
  }
}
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
    <p class="small muted">仅 HRBP / COE / 管理员可见。</p>
  </div>
  <div v-else>
    <div class="card" style="margin-bottom: 14px">
      <h3>
        战略视角 <span class="hint">全公司团队技能点分布 · 战斗力 · 效率 · 缺口 · 单点风险</span>
        <button class="btn ghost small" :disabled="loading" @click="load">{{ loading ? "加载中…" : "刷新" }}</button>
      </h3>
      <p class="small muted" style="margin: 0">
        团队战力 = 成员技能分之和；效率 = 人均技能分；缺口 = 岗位技能矩阵要求（L×20 分） vs 团队最高分；单点风险 = 该技能 ≥60 分只有 1 人。
      </p>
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
        <h3>技能缺口 <span class="hint">岗位技能矩阵 vs 团队最高分</span></h3>
        <div v-if="!data.gaps.length" class="ok-box">没有缺口 ✓</div>
        <div v-for="(g, i) in data.gaps" :key="i" class="kv-row">
          <span class="k"><span class="tag">{{ g.team }}</span> {{ skillOf(D, g.skill).name }}</span>
          <span class="v small">需要 {{ g.need }} 分 / 团队最高 {{ g.best }}</span>
        </div>

        <h3 style="margin-top: 14px">单点风险 <span class="hint">该技能 ≥60 分只有 1 人</span></h3>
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
        <button v-if="hasNeo4j" class="btn ghost small" :disabled="syncing" @click="syncNeo4j">{{ syncing ? "同步中…" : "同步到 Neo4j" }}</button>
      </h3>
      <p class="small muted" style="margin: 0" v-if="!hasNeo4j">
        未安装 neo4j 插件：使用内置关系数据降级（系统 → 插件 可安装）。
      </p>
      <p class="small muted" style="margin: 0" v-else>
        已安装 neo4j 插件：点「同步到 Neo4j」写入 人—技能—项目—团队 图（连接配置在 系统 → 插件 → Neo4j）。
      </p>
    </div>
  </div>
</template>
