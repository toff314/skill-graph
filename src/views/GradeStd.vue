<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { roleName, skillOf } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const std = computed(() => D.value.meta.gradeStandards || {});

// 岗位技能矩阵（M2）：HRBP / COE / 管理员可维护
const canEdit = computed(() => ["hrbp", "coe", "admin"].includes(store.role));
const editRole = ref(null);
const editRows = ref([]);
function openEdit(r) {
  editRole.value = r;
  editRows.value = (D.value.roleReqs[r.id] || []).map(([sid, min]) => ({ sid, min }));
}
function addRow() {
  editRows.value.push({ sid: "", min: 2 });
}
function rmRow(i) {
  editRows.value.splice(i, 1);
}
async function saveEdit() {
  const reqs = editRows.value.filter((x) => x.sid).map((x) => [x.sid, Number(x.min) || 1]);
  const out = await store.run(() => api.updateRoleReqs(editRole.value.id, reqs), "岗位技能矩阵已保存");
  if (out) editRole.value = null;
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>任职资格标准</h1>
        <p class="sub">来源：示例职级标准（示例数据）</p>
      </div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <h3>职级评分档位 <span class="hint">A/B/C ↔ P4/P3/P2（与 L1–L5 的映射为草案）</span></h3>
      <table class="dict-table">
        <thead><tr><th>评分档</th><th>职级 P</th><th>技术级别 T</th><th>对应能力等级</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="b in std.gradeBands || []" :key="b.band">
            <td><b>{{ b.band }}</b></td>
            <td>{{ b.p }}</td>
            <td>{{ b.t }}</td>
            <td>L{{ b.level }}</td>
            <td class="small muted">{{ b.label }}</td>
          </tr>
        </tbody>
      </table>
      <p class="small muted" style="margin: 8px 0 0">{{ std.note }}</p>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>安全序列 · 能力项评估（3 项）</h3>
        <div v-for="d in (std.security || {}).abilityDims || []" :key="d.name" class="ind">
          <div class="ind-head"><b>{{ d.name }}</b></div>
          <div class="small" style="margin-top: 4px"><b>C 中级</b>：{{ d.C }}</div>
          <div class="small"><b>B 高级</b>：{{ d.B }}</div>
          <div class="small"><b>A 专家级</b>：{{ d.A }}</div>
        </div>
      </div>
      <div class="card">
        <h3>安全序列 · 工作成果及贡献（7 项）</h3>
        <div v-for="(x, i) in (std.security || {}).contributionDims || []" :key="x" class="kv-row">
          <span class="k">{{ i + 1 }}</span><span class="v">{{ x }}</span>
        </div>
        <p class="small muted" style="margin-top: 6px">评分从 C → B → A 层层递进；A 对应 P4、B 对应 P3、C 对应 P2。</p>
      </div>
    </div>

    <div class="grid-2 even mt14">
      <div class="card">
        <h3>安全序列方向（{{ ((std.security || {}).directions || []).length }}）</h3>
        <div>
          <span v-for="d in (std.security || {}).directions || []" :key="d" class="tag" style="margin: 2px 3px 2px 0">{{ d }}</span>
        </div>
        <h3 style="margin-top: 12px">标准岗位（{{ ((std.security || {}).standardPositions || []).length }}）</h3>
        <div>
          <span v-for="p in (std.security || {}).standardPositions || []" :key="p" class="tag" style="margin: 2px 3px 2px 0">{{ p }}</span>
        </div>
      </div>

      <div class="card">
        <h3>项目管理类 / 产品类</h3>
        <div class="kv-row">
          <span class="k">项目管理类</span>
          <span class="v small">{{ (std.pm || {}).note }}；职级：{{ ((std.pm || {}).grades || []).join(" / ") }}；{{ ((std.pm || {}).names || []).join(" / ") }}</span>
        </div>
        <div class="kv-row">
          <span class="k">产品类</span>
          <span class="v small">子序列：{{ ((std.product || {}).subseries || []).join(" / ") }}；{{ (std.product || {}).score }}</span>
        </div>
        <h3 style="margin-top: 12px">6 类岗位 ↔ 序列</h3>
        <div v-for="(v, k) in std.roleSeriesMap || {}" :key="k" class="kv-row">
          <span class="k">{{ roleName(D, k) }}</span><span class="v small">{{ v }}</span>
        </div>
      </div>
    </div>

    <div class="card mt14">
      <h3>岗位技能矩阵 · 职级期望线 <span class="hint">岗位基线（roleReqs） + 职级期望（草案）</span></h3>
      <table class="dict-table">
        <thead><tr><th>岗位</th><th>核心技能要求（岗位基线）</th><th>职级期望线</th><th v-if="canEdit">操作</th></tr></thead>
        <tbody>
          <tr v-for="r in D.roles" :key="r.id">
            <td><b>{{ r.name }}</b></td>
            <td class="small">{{ (D.roleReqs[r.id] || []).map(([sid, min]) => skillOf(D, sid).name + ' L' + min).join(' · ') }}</td>
            <td class="small muted">C/P2 → L2 · B/P3/T7 → L3 · A/P4/T9 → L4</td>
            <td v-if="canEdit"><button class="btn small" @click="openEdit(r)">编辑</button></td>
          </tr>
        </tbody>
      </table>
      <p class="small muted" style="margin: 8px 0 0">职级期望线为草案（按《任职资格与评级表》A/B/C ↔ P4/P3/P2 换算），需 COE 确认。</p>
    </div>

    <div v-if="editRole" class="modal-mask" @click.self="editRole = null">
      <div class="modal" style="width: 560px">
        <h3>编辑岗位技能矩阵 · {{ editRole.name }}</h3>
        <div v-for="(row, i) in editRows" :key="i" class="form-row" style="display: flex; gap: 8px; align-items: center">
          <select v-model="row.sid" style="flex: 1">
            <option value="" disabled>选择技能</option>
            <option v-for="s in D.skills" :key="s.id" :value="s.id">{{ s.id }} · {{ s.name }}（{{ s.cat }}）</option>
          </select>
          <select v-model.number="row.min" style="width: 90px">
            <option v-for="n in 5" :key="n" :value="n">L{{ n }}</option>
          </select>
          <button class="btn small" @click="rmRow(i)">删</button>
        </div>
        <button class="btn small" @click="addRow">+ 加一行</button>
        <div class="modal-actions">
          <button class="btn" @click="editRole = null">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="saveEdit">保存</button>
        </div>
      </div>
    </div>

    <div class="card mt14">
      <h3>来源（Wiki）</h3>
      <div v-for="s in std.sources || []" :key="s.pageId" class="kv-row">
        <span class="k">{{ s.name }}</span>
        <span class="v"><a :href="s.url" target="_blank" rel="noreferrer" class="muted">page {{ s.pageId }} ↗</a></span>
      </div>
    </div>
  </div>
</template>
