<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { roleName } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const orgs = computed(() => D.value.orgs || []);
const people = computed(() => D.value.people || []);

const newName = ref("");
const newParent = ref("");

const treeList = computed(() => {
  const out = [];
  const seen = new Set();
  const walk = (pid, depth) => {
    orgs.value
      .filter((o) => (o.parentId || null) === pid)
      .sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)))
      .forEach((o) => {
        if (seen.has(o.id)) return;
        seen.add(o.id);
        out.push({ ...o, depth });
        walk(o.id, depth + 1);
      });
  };
  walk(null, 0);
  // 父节点指向不存在的组织：兜底展示
  for (const o of orgs.value) if (!seen.has(o.id)) out.push({ ...o, depth: 0 });
  return out;
});

const membersOf = (o) => people.value.filter((p) => p.orgId === o.id);
const leaderName = (id) => (people.value.find((p) => p.id === id) || {}).name || "";

async function addOrg() {
  const name = newName.value.trim();
  if (!name) return;
  const out = await store.run(() => api.createOrg({ name, parentId: newParent.value || null }), "组织已创建");
  if (out) {
    newName.value = "";
    newParent.value = "";
  }
}

async function setParent(o, parentId) {
  if ((o.parentId || "") === parentId) return;
  await store.run(() => api.updateOrg(o.id, { parentId: parentId || null }), "上级已更新");
}

async function setLeader(o, leaderId) {
  if ((o.leaderId || "") === leaderId) return;
  await store.run(() => api.updateOrg(o.id, { leaderId: leaderId || null }), "负责人已更新");
}

async function renameOrg(o) {
  const name = prompt("组织名称", o.name);
  if (!name || name.trim() === o.name) return;
  await store.run(() => api.updateOrg(o.id, { name: name.trim() }), "组织已改名");
}

async function delOrg(o) {
  if (!confirm(`删除组织「${o.name}」？`)) return;
  await store.run(() => api.deleteOrg(o.id), "组织已删除");
}

const syncing = ref(false);
async function syncTengyun() {
  syncing.value = true;
  try {
    const out = await api.syncOrgsTengyun({});
    store.toast(`工时系统部门 ${out.departments} 条路径，新增 ${out.added} 个组织（共 ${out.total}）`, "ok");
    await store.load();
  } catch (e) {
    store.toast(e.message || "同步失败", "error");
  } finally {
    syncing.value = false;
  }
}
</script>

<template>
  <div>
    <div class="card">
      <h3>组织架构 <span class="hint">部门 / 团队树 · 成员按「我的档案 → 团队/部门」归属组织</span></h3>
      <p class="small muted" style="margin: 0 0 10px">
        成员归属挂在 <code>people.orgId</code>；HRBP 战略视角按团队聚合、团队技能地图可按组织筛选。删组织前需先移走下级/成员。
      </p>

      <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px">
        <input v-model="newName" placeholder="新组织名称，如 云安全管理部" style="width: 220px" @keyup.enter="addOrg" />
        <select v-model="newParent" style="max-width: 220px">
          <option value="">（顶层）</option>
          <option v-for="o in treeList" :key="o.id" :value="o.id">{{ "　".repeat(o.depth) }}{{ o.name }}</option>
        </select>
        <button class="btn primary small" :disabled="!newName.trim() || store.busy" @click="addOrg">+ 新增组织</button>
        <span style="flex: 1"></span>
        <button class="btn ghost small" :disabled="syncing" @click="syncTengyun">{{ syncing ? "同步中…" : "从工时系统同步组织" }}</button>
      </div>

      <div v-if="!treeList.length" class="empty">还没有组织 —— 上面输入名称新建第一个。</div>
      <table v-else class="dict-table">
        <thead>
          <tr><th>组织</th><th>上级</th><th>负责人</th><th>成员</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="o in treeList" :key="o.id">
            <td>
              <span :style="{ paddingLeft: o.depth * 18 + 'px' }">
                🏢 <b>{{ o.name }}</b> <span class="small muted">{{ o.id }}</span>
              </span>
            </td>
            <td>
              <select :value="o.parentId || ''" @change="(e) => setParent(o, e.target.value)">
                <option value="">（顶层）</option>
                <option v-for="p in orgs.filter((x) => x.id !== o.id)" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </td>
            <td>
              <select :value="o.leaderId || ''" @change="(e) => setLeader(o, e.target.value)">
                <option value="">—</option>
                <option v-for="p in people" :key="p.id" :value="p.id">{{ p.name }}（{{ roleName(D, p.role) }}）</option>
              </select>
            </td>
            <td class="small muted">{{ membersOf(o).map((p) => p.name).join("、") || "—" }}</td>
            <td>
              <button class="btn ghost small" @click="renameOrg(o)">改名</button>
              <button class="btn danger small" @click="delOrg(o)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
