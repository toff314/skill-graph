<script setup>
import { computed, ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { skillOf, roleName } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const canView = computed(() => ["hrbp", "coe", "admin"].includes(store.role));

const plans = ref([]);
const loading = ref(false);
const draft = ref(null);

async function load() {
  if (!canView.value) return;
  loading.value = true;
  try {
    plans.value = await api.strategyPlans();
  } catch (e) {
    store.toast(e.message || "加载失败", "error");
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function startDraft() {
  draft.value = { title: "", orgId: "", period: `${new Date().getFullYear()} 年度`, items: [] };
}
function cancelDraft() {
  draft.value = null;
}

async function suggest() {
  if (!draft.value) return;
  try {
    const items = await api.strategySuggest(draft.value.orgId || undefined);
    draft.value.items = (items || []).map((x) => ({ ...x, action: "培训", note: "" }));
    store.toast(items.length ? `按岗位技能矩阵找到 ${items.length} 项缺口` : "该组织没有缺口", "ok");
  } catch (e) {
    store.toast(e.message || "生成建议失败", "error");
  }
}

async function savePlan() {
  if (!draft.value) return;
  if (!draft.value.title.trim()) return store.toast("请填写规划标题", "error");
  const body = {
    title: draft.value.title.trim(),
    orgId: draft.value.orgId || null,
    period: draft.value.period || "",
    items: draft.value.items.map((it) => ({
      skill: it.skill,
      targetLevel: it.targetLevel,
      targetCount: it.targetCount,
      action: it.action || "培训",
      note: it.note || "",
    })),
  };
  const out = await store.run(() => api.createStrategyPlan(body), "战略规划已保存");
  if (out) {
    draft.value = null;
    load();
  }
}

async function delPlan(p) {
  if (!confirm(`删除战略规划「${p.title}」？`)) return;
  await store.run(() => api.deleteStrategyPlan(p.id), "已删除");
  load();
}

const ACTIONS = ["招聘", "培训", "项目", "导师", "其他"];
const orgName = (id) => (id ? (D.value.orgs || []).find((o) => o.id === id)?.name || id : "全公司");
</script>

<template>
  <div v-if="!canView" class="card">
    <h3>战略规划</h3>
    <p class="small muted">仅 HRBP / COE / 管理员可见。</p>
  </div>
  <div v-else>
    <div class="card" style="margin-bottom: 14px">
      <h3>
        战略规划 <span class="hint">按「岗位技能矩阵 × 组织现状」算缺口 → 定目标 → 定行动（招聘 / 培训 / 项目 / 导师）</span>
        <button class="btn ghost small" :disabled="loading" @click="load">{{ loading ? "加载中…" : "刷新" }}</button>
        <button v-if="!draft" class="btn primary small" @click="startDraft">+ 新建规划</button>
      </h3>
    </div>

    <div v-if="draft" class="card" style="margin-bottom: 14px">
      <h3>新建战略规划</h3>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <input v-model="draft.title" placeholder="规划标题，如 2027 云安全团队能力提升" style="width: 280px" />
        <select v-model="draft.orgId" style="max-width: 200px">
          <option value="">全公司</option>
          <option v-for="o in D.orgs || []" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <input v-model="draft.period" placeholder="周期，如 2027 年度" style="width: 130px" />
        <button class="btn primary small" @click="suggest">按岗位技能缺口生成建议</button>
      </div>

      <div v-if="draft.items.length" style="margin-top: 10px">
        <table class="dict-table">
          <thead>
            <tr><th>技能</th><th>目标等级</th><th>目标人数</th><th>当前达标</th><th>行动</th><th>备注</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="(it, i) in draft.items" :key="i">
              <td>{{ skillOf(D, it.skill).name }}</td>
              <td>L{{ it.targetLevel }}</td>
              <td><input v-model.number="it.targetCount" type="number" min="1" max="999" style="width: 64px" /></td>
              <td>{{ it.current }}</td>
              <td>
                <select v-model="it.action">
                  <option v-for="a in ACTIONS" :key="a" :value="a">{{ a }}</option>
                </select>
              </td>
              <td><input v-model="it.note" placeholder="备注" style="width: 160px" /></td>
              <td><button class="btn ghost small" @click="draft.items.splice(i, 1)">删</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="small muted" style="margin: 10px 0 0">选好组织后点「按岗位技能缺口生成建议」，或直接保存空规划。</p>

      <div style="margin-top: 10px; display: flex; gap: 8px">
        <button class="btn primary small" :disabled="store.busy" @click="savePlan">保存规划</button>
        <button class="btn ghost small" @click="cancelDraft">取消</button>
      </div>
    </div>

    <div v-if="!plans.length" class="card"><p class="empty">还没有战略规划 —— 点「+ 新建规划」。</p></div>
    <div v-for="p in plans" :key="p.id" class="card" style="margin-bottom: 14px">
      <h3>
        {{ p.title }}
        <span class="badge" :class="p.progress >= 100 ? 'ok' : 'info'">进度 {{ p.progress }}%（{{ p.doneCount }}/{{ p.totalCount }}）</span>
        <span class="hint">{{ orgName(p.orgId) }} · {{ p.period || "—" }} · {{ p.createdBy }} {{ p.createdAt }}</span>
        <button class="btn ghost small" @click="delPlan(p)">删除</button>
      </h3>
      <div class="xpbar big"><i :style="{ width: p.progress + '%' }"></i></div>
      <table class="dict-table" style="margin-top: 8px">
        <thead>
          <tr><th>技能</th><th>目标</th><th>当前达标</th><th>行动</th><th>备注</th></tr>
        </thead>
        <tbody>
          <tr v-for="(it, i) in p.items" :key="i">
            <td>{{ skillOf(D, it.skill).name }} <span v-if="it.role" class="small muted">{{ roleName(D, it.role) }}</span></td>
            <td>L{{ it.targetLevel }} × {{ it.targetCount }} 人</td>
            <td>
              {{ it.current }}/{{ it.targetCount }}
              <span class="badge" :class="it.done ? 'ok' : 'warn'">{{ it.done ? "达成" : "进行中" }}</span>
            </td>
            <td><span class="tag">{{ it.action }}</span></td>
            <td class="small muted">{{ it.note || "—" }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="!p.items.length" class="small muted" style="margin: 6px 0 0">（空规划）</p>
    </div>
  </div>
</template>
