<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const fileInput = ref(null);

async function doExport() {
  try {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `skillgraph-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    store.toast("已导出全部数据（JSON）", "ok");
  } catch (e) {
    store.toast(e.message || "导出失败", "error");
  }
}

async function onFile(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let bundle;
  try {
    bundle = JSON.parse(await f.text());
  } catch {
    return store.toast("文件不是合法 JSON", "error");
  }
  const summary = `技能 ${bundle.skills ? bundle.skills.length : "?"} / 成员 ${bundle.people ? bundle.people.length : "?"} / 项目 ${bundle.projects ? bundle.projects.length : "?"}`;
  if (!confirm(`将用「${f.name}」覆盖当前全部数据（${summary}），确定？`)) return;
  await store.run(() => api.importData(bundle), "导入成功");
}

async function reset() {
  if (!confirm("确定重置演示数据？所有修改会丢失。")) return;
  await store.run(() => api.reset(), "数据已重置");
}
</script>

<template>
  <div>
    <div class="page-head">
      <div><h1>审计日志</h1><p class="sub">记录所有写操作（角色 / 动作 / 目标 / 时间）</p></div>
      <div class="inline-actions">
        <button class="btn ghost" @click="doExport">导出全部数据（JSON）</button>
        <button class="btn ghost" @click="fileInput.click()">一键导入数据</button>
        <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onFile" />
        <button class="btn danger" @click="reset">重置演示数据</button>
      </div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <p class="small muted" style="margin: 0">
        导出得到的是整个租户的全部数据（meta / 技能词典 / 岗位矩阵 / 成员 / 项目 / 绩效 / 技能候选）。
        换一台环境时，在「一键导入数据」选择该 JSON 即可恢复完整数据（仅管理员可导入，服务端会校验技能引用）。
      </p>
    </div>

    <div class="card">
      <table v-if="D.audits.length" class="audit-table">
        <thead>
          <tr><th>时间</th><th>角色</th><th>动作</th><th>目标</th><th>详情</th></tr>
        </thead>
        <tbody>
          <tr v-for="a in D.audits" :key="a.id">
            <td class="mono">{{ a.at }}</td>
            <td>{{ a.actor }}</td>
            <td>{{ a.action }}</td>
            <td>{{ a.target }}</td>
            <td class="small muted">{{ a.detail }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="empty">还没有审计记录（写操作会记录在这里）</p>
    </div>
  </div>
</template>
