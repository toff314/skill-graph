<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const jds = computed(() => D.value.jds || []);
const perms = computed(() => {
  const r = (D.value.rbacRoles || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canWrite = computed(() => perms.value.includes("*") || perms.value.includes("skill:write"));

const fileInput = ref(null);
const analysis = ref(null);
const busy = ref(false);

async function onFile(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let data;
  try {
    data = JSON.parse(await f.text());
  } catch {
    return store.toast("文件不是合法 JSON", "error");
  }
  if (!data || !Array.isArray(data.jobs)) return store.toast("不是 boss-jobs 模板（缺 jobs）", "error");
  busy.value = true;
  try {
    const out = await api.importJd(data);
    store.toast(`已导入 JD：新增 ${out.added}，更新 ${out.updated}（共 ${out.total}）`, "ok");
    analysis.value = null;
    await store.load();
  } catch (err) {
    store.toast(err.message || "导入失败", "error");
  } finally {
    busy.value = false;
  }
}

async function analyze() {
  busy.value = true;
  try {
    analysis.value = await api.analyzeJd();
  } catch (e) {
    store.toast(e.message || "分析失败", "error");
  } finally {
    busy.value = false;
  }
}

async function apply() {
  busy.value = true;
  try {
    const out = await api.applyJd();
    store.toast(`已合入：新增技能 ${out.addedSkills.length} 项、岗位 ${out.addedRoles.length} 个（词典 ${out.totalSkills} 项 / 岗位 ${out.roles} 类）`, "ok");
    await store.load();
  } catch (e) {
    store.toast(e.message || "合入失败", "error");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>JD 洞察</h1>
        <p class="sub">招聘 JD（BOSS 直聘 <code>boss-jobs.json</code>）→ 技能频次 + 岗位要求 → 一键合入 词典 / 岗位 / 岗位矩阵</p>
      </div>
      <div class="inline-actions" v-if="canWrite">
        <button class="btn ghost small" :disabled="busy" @click="fileInput.click()">导入 JD（boss-jobs.json）</button>
        <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onFile" />
        <button v-if="jds.length" class="btn primary small" :disabled="busy" @click="analyze">分析 JD</button>
        <button v-if="analysis" class="btn primary small" :disabled="busy" @click="apply">一键合入词典 / 岗位矩阵</button>
      </div>
    </div>

    <div v-if="!jds.length" class="card">
      <p class="empty">
        还没有 JD 数据 —— 用 <code>plugins/boss/boss-cli</code> 导出 <code>boss-jobs.json</code> 后点右上角「导入 JD」。
      </p>
    </div>

    <template v-else>
      <div class="card" style="margin-bottom: 14px">
        <b>已导入 {{ jds.length }} 条 JD</b>
        <span class="small muted"> · 最新抓取：{{ jds[jds.length - 1].fetchedAt || "—" }}</span>
      </div>

      <div v-if="analysis" class="card" style="margin-bottom: 14px">
        <h3>分析结果 <span class="hint">{{ analysis.jobs }} 条 JD · {{ analysis.skills.length }} 个技能 · {{ analysis.roles.length }} 类岗位</span></h3>
        <div class="grid-2 even">
          <div>
            <h4>技能频次 Top</h4>
            <table class="dict-table">
              <thead><tr><th>技能</th><th>出现 JD 数</th></tr></thead>
              <tbody>
                <tr v-for="s in analysis.skills.slice(0, 20)" :key="s.name">
                  <td>{{ s.name }}</td>
                  <td>{{ s.count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div>
            <h4>岗位 → 技能要求（建议）</h4>
            <div v-for="r in analysis.roles" :key="r.id" class="kv-row">
              <span class="k"><b>{{ r.name }}</b> <span class="small muted">{{ r.jobs }} 条 JD</span></span>
              <span class="v small">{{ r.reqs.map((x) => x.skill + " L" + x.min).join(" · ") }}</span>
            </div>
            <p v-if="!analysis.roles.length" class="small muted">没有识别出岗位（JD 标题里没命中岗位关键词）</p>
          </div>
        </div>
      </div>

      <div class="card">
        <h3>JD 列表 <span class="hint">最新 {{ Math.min(jds.length, 100) }} 条</span></h3>
        <table class="dict-table">
          <thead><tr><th>职位</th><th>公司</th><th>城市</th><th>薪资</th><th>经验/学历</th><th>技能标签</th></tr></thead>
          <tbody>
            <tr v-for="j in jds.slice(-100).reverse()" :key="j.jobId">
              <td><b>{{ j.title }}</b></td>
              <td>{{ j.company }}</td>
              <td>{{ j.city }}</td>
              <td>{{ j.salary }}</td>
              <td class="small muted">{{ j.experience }} · {{ j.degree }}</td>
              <td class="small muted">{{ (j.skills || []).join("、") }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
