<script setup>
import { computed } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { skillOf } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);

const perms = computed(() => {
  const r = (D.value.rbacRoles || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canWrite = computed(() => perms.value.includes("*") || perms.value.includes("role:write"));
async function addRole() {
  const name = prompt("新岗位名称，如 安全研发");
  if (!name || !name.trim()) return;
  await store.run(() => api.createRole({ name: name.trim() }), "岗位已创建");
}

const cards = computed(() =>
  (D.value.roles || []).map((r) => {
    const reqs = D.value.roleReqs[r.id] || [];
    const members = (D.value.people || []).filter((p) => p.role === r.id);
    const items = reqs.map(([sid, min]) => {
      const met = members.filter((p) => (((p.skills || {})[sid] || {}).level || 0) >= min).length;
      return { sid, min, met, total: members.length, gap: Math.max(0, members.length - met) };
    });
    return { r, members, items };
  })
);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>职位与技能</h1>
        <p class="sub">岗位 → 技能要求（岗位基线 roleReqs）→ 在岗人员 → 覆盖 / 缺口（在「任职资格」tab 维护岗位技能矩阵）</p>
      </div>
      <button v-if="canWrite" class="btn primary small" @click="addRole">+ 新增岗位</button>
    </div>

    <div class="grid-2 even">
      <div v-for="c in cards" :key="c.r.id" class="card">
        <div class="pc-head">
          <b>{{ c.r.name }}</b>
          <span class="badge info">{{ c.members.length }} 人在岗</span>
        </div>
        <div v-if="!c.items.length" class="empty small" style="margin: 8px 0">未配置岗位技能要求</div>
        <table v-else class="dict-table" style="margin-top: 8px">
          <thead>
            <tr><th>技能要求</th><th>达标</th><th>缺口</th></tr>
          </thead>
          <tbody>
            <tr v-for="it in c.items" :key="it.sid">
              <td>{{ skillOf(D, it.sid).name }} <span class="small muted">≥ L{{ it.min }}</span></td>
              <td>{{ it.met }}/{{ it.total }}</td>
              <td :class="{ 'gap-txt': it.gap > 0 }">{{ it.gap }}</td>
            </tr>
          </tbody>
        </table>
        <div class="small muted" v-if="c.members.length" style="margin-top: 6px">
          在岗：{{ c.members.map((m) => m.name).join("、") }}
        </div>
      </div>
    </div>
    <p v-if="!(D.roles || []).length" class="empty">还没有岗位数据（导入 JD 或技能词典后自动生成）</p>
  </div>
</template>

<style>
.gap-txt { color: #b45309; font-weight: 600; }
</style>
