<script setup>
import { computed, ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { roleName, STATUS_TXT } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const canReview = computed(() => ["manager", "hrbp", "coe", "admin"].includes(store.role));
const data = ref(null);
const loading = ref(false);

async function load() {
  if (!canReview.value) return;
  loading.value = true;
  try {
    data.value = await api.pendingReviews();
  } catch (e) {
    store.toast(e.message || "加载失败", "error");
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function approve(it) {
  await store.run(() => api.confirmSkill(it.pid, it.sid), `已认证：${it.name} · ${it.skill}`);
  await load();
}
async function reject(it) {
  if (!confirm(`驳回并移除「${it.name}」的「${it.skill}」？`)) return;
  await store.run(() => api.rejectSkill(it.pid, it.sid), "已驳回");
  await load();
}
async function saveLeader(it, v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10) return;
  await store.run(() => api.rateSkill(it.pid, it.sid, { leader: n }), `已给「${it.name} · ${it.skill}」领导评 ${n}`);
  await load();
}
</script>

<template>
  <div v-if="!canReview" class="card">
    <h3>技能审核</h3>
    <p class="small muted">仅主管 / HRBP / COE / 管理员可见。</p>
  </div>
  <div v-else>
    <div class="card" style="margin-bottom: 14px">
      <h3>
        待审核技能 <span class="hint">自动抽取（简历 / 采集 / JD）的 pending / 自评 技能，主管审核打分后变「已认证」</span>
        <button class="btn ghost small" :disabled="loading" @click="load">{{ loading ? "加载中…" : "刷新" }}</button>
      </h3>
      <p class="small muted" style="margin: 0">
        操作：给「领导评（0–10）」→ 点「审核通过」（状态变已认证）；认错了就「驳回」（从成员档案移除）。本人确认请到「我的档案 → 证据链」。
      </p>
    </div>

    <div v-if="data" class="card">
      <div v-if="!data.total" class="ok-box">没有待审核的技能 ✓</div>
      <table v-else class="dict-table">
        <thead>
          <tr>
            <th>成员</th>
            <th>技能</th>
            <th>等级 / 分数</th>
            <th>状态</th>
            <th>证据</th>
            <th>领导评</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="it in data.items" :key="it.pid + it.sid">
            <td><b>{{ it.name }}</b><div class="small muted">{{ roleName(D, it.role) }}</div></td>
            <td>{{ it.skill }}</td>
            <td>L{{ it.level }} · {{ it.score }} 分</td>
            <td><span class="badge" :class="it.status === 'self' ? 'info' : 'warn'">{{ STATUS_TXT[it.status] || it.status }}</span></td>
            <td class="small muted">
              <div v-for="(e, i) in it.ev" :key="i">[{{ e.t }}] {{ String(e.text || "").slice(0, 60) }}</div>
            </td>
            <td>
              <input
                type="number"
                min="0"
                max="10"
                step="1"
                :value="it.leader || 0"
                style="width: 56px"
                @change="(e) => saveLeader(it, e.target.value)"
              />
            </td>
            <td>
              <button class="btn primary small" @click="approve(it)">审核通过</button>
              <button class="btn ghost small" @click="reject(it)">驳回</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
