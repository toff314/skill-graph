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
onMounted(() => {
  if (canView.value) load();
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
            <tr v-for="(t, i) in data.teams" :key="t.team">
              <td>{{ i + 1 }}</td>
              <td><b>{{ t.team }}</b></td>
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
  </div>
</template>
