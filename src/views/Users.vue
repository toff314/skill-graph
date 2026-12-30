<script setup>
import { ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const list = ref([]);
const loading = ref(false);
const showArchived = ref(false);

async function load() {
  loading.value = true;
  try {
    list.value = await api.users(showArchived.value);
  } catch (e) {
    store.toast(e.message || "加载失败", "error");
  } finally {
    loading.value = false;
  }
}

async function archive(u) {
  if (!confirm(`归档账号「${u.username}」？\n归档后不能登录，但成员档案 / 技能 / 证据 / 经验都会保留，可随时恢复。`)) return;
  await store.run(() => api.archiveUser(u.id), "账号已归档（数据保留）");
  await load();
}

async function unarchive(u) {
  if (!confirm(`恢复账号「${u.username}」？`)) return;
  await store.run(() => api.unarchiveUser(u.id), "账号已恢复");
  await load();
}

onMounted(load);
</script>

<template>
  <div>
    <div class="card">
      <h3>
        账号管理
        <span class="hint">{{ list.length }} 个账号 · 归档 = 停用但保留档案数据，可恢复</span>
        <label class="small muted" style="margin-left: 8px"><input v-model="showArchived" type="checkbox" @change="load" /> 显示已归档</label>
        <button class="btn ghost small" :disabled="loading" @click="load">{{ loading ? "加载中…" : "刷新" }}</button>
      </h3>
      <table class="dict-table">
        <thead>
          <tr>
            <th>用户名</th>
            <th>角色</th>
            <th>关联成员档案</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in list" :key="u.id">
            <td><b>{{ u.username }}</b> <span class="small muted">{{ u.id }}</span></td>
            <td><span class="tag">{{ u.role }}</span></td>
            <td>{{ u.personName || "—" }} <span class="small muted">{{ u.personId || "" }}</span></td>
            <td>
              <span v-if="u.archived" class="badge warn">已归档</span>
              <span v-else class="badge ok">正常</span>
              <span v-if="u.archived" class="small muted">{{ String(u.archivedAt || "").slice(0, 10) }}</span>
            </td>
            <td>
              <span v-if="u.self" class="small muted">当前账号</span>
              <button v-else-if="!u.archived" class="btn ghost small" @click="archive(u)">归档</button>
              <button v-else class="btn primary small" @click="unarchive(u)">恢复</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
