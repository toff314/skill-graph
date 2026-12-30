<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const interest = computed(() => D.value.interest || { questions: [], dims: [], scale: [], roleHints: {} });
const questions = computed(() => interest.value.questions || []);
const dims = computed(() => interest.value.dims || []);
const scale = computed(() => interest.value.scale || []);

const answers = reactive(Object.fromEntries((interest.value.questions || []).map((q) => [q.id, 0])));
const showResult = ref(false);
const result = ref(null);

const saved = computed(() => D.value.interestResult || null);
const answered = computed(() => Object.values(answers).filter((v) => v > 0).length);
const total = computed(() => questions.value.length);

/** 根据六维得分算岗位方向匹配（岗位 ↔ 两个 RIASEC 维度的均值） */
function hintsFor(scores) {
  const roles = D.value.roles || [];
  const pairs = Object.entries(interest.value.roleHints || {}).filter(([rid]) => !roles.length || roles.some((r) => r.id === rid));
  const hints = pairs.map(([rid, dd]) => ({
    rid,
    name: (roles.find((r) => r.id === rid) || {}).name || rid,
    score: Math.round(dd.reduce((s, x) => s + (scores[x] || 0), 0) / dd.length),
    dims: dd,
  }));
  hints.sort((a, b) => b.score - a.score);
  return hints;
}

// 页面一进来就展示最新的已保存结果（不用重新答题）
function loadSaved() {
  const r = saved.value;
  if (!r || !r.scores) return;
  result.value = { ...r, hints: hintsFor(r.scores) };
  showResult.value = true;
}

function retake() {
  for (const q of questions.value) answers[q.id] = 0;
  result.value = null;
  showResult.value = false;
}

watch(saved, (v) => { if (v && !showResult.value) loadSaved(); }, { immediate: true });

function compute() {
  if (answered.value < total.value) return;
  const sums = {};
  const counts = {};
  for (const q of questions.value) {
    const a = answers[q.id];
    sums[q.dim] = (sums[q.dim] || 0) + a;
    counts[q.dim] = (counts[q.dim] || 0) + 1;
  }
  const scores = {};
  for (const d of dims.value) scores[d.code] = Math.round(((sums[d.code] - counts[d.code]) / (4 * counts[d.code])) * 100);
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  result.value = { scores, code: sorted.slice(0, 3).map(([k]) => k).join(""), top: sorted.slice(0, 3).map(([k]) => k), hints: hintsFor(scores) };
  showResult.value = true;
}

async function save() {
  if (!result.value) return;
  await store.run(() => api.saveInterest(result.value), "测评结果已保存");
  loadSaved(); // 保存后按最新结果展示
}

const radar = computed(() => {
  if (!showResult.value || !result.value) return null;
  const ds = dims.value;
  const n = ds.length;
  const cx = 150, cy = 140, R = 100;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * R * r, cy + Math.sin(a) * R * r];
  };
  const poly = (arr) => arr.map((v, i) => pt(i, Math.max(v, 0.02)).map((x) => x.toFixed(1)).join(",")).join(" ");
  const vals = ds.map((d) => (result.value.scores[d.code] || 0) / 100);
  return {
    rings: [0.25, 0.5, 0.75, 1].map((r) => ds.map((_, i) => pt(i, r).map((x) => x.toFixed(1)).join(",")).join(" ")),
    axes: ds.map((_, i) => { const [x, y] = pt(i, 1); return { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1) }; }),
    pts: poly(vals),
    dots: vals.map((v, i) => { const [x, y] = pt(i, Math.max(v, 0.02)); return { x: x.toFixed(1), y: y.toFixed(1) }; }),
    labels: ds.map((d, i) => { const [x, y] = pt(i, 1.2); return { x: x.toFixed(1), y: y.toFixed(1), text: `${d.code} ${d.name}` }; }),
  };
});
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>职业兴趣测评</h1>
        <p class="sub">O*NET Interest Profiler / My Next Move 的 RIASEC 30 题（<a :href="interest.sourceUrl" target="_blank" rel="noreferrer" class="muted">官方入口 ↗</a>）</p>
      </div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <p class="small muted" style="margin: 0">
        对每道题选择喜欢程度（1 = 非常不喜欢 … 5 = 非常喜欢）。全答完后查看结果；结果可以保存到
        <template v-if="saved"> 最新保存：<span class="badge info">{{ saved.code }}</span> {{ saved.at }}</template>
        <template v-else> 还没有保存过测评结果。</template>
        <button v-if="saved && !showResult" class="btn ghost small" style="margin-left: 8px" @click="loadSaved">查看保存的结果</button>
      </p>
    </div>

    <div v-if="!showResult" class="card">
      <div class="q-grid">
        <div v-for="(q, i) in questions" :key="q.id" class="q-row">
          <span class="q-text">{{ i + 1 }}. {{ q.text }}</span>
          <select v-model.number="answers[q.id]">
            <option :value="0">请选择</option>
            <option v-for="s in scale" :key="s.value" :value="s.value">{{ s.value }} · {{ s.label }}</option>
          </select>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 10px; margin-top: 12px">
        <span class="small muted">已答 {{ answered }} / {{ total }}</span>
        <button class="btn primary" :disabled="answered < total" @click="compute">查看结果</button>
      </div>
    </div>

    <div v-if="showResult && result" class="card mt14">
      <h3>测评结果 <span class="hint">RIASEC 前三：<b>{{ result.code }}</b></span></h3>
      <div class="grid-2 even">
        <div>
          <svg viewBox="0 0 300 290" class="radar-svg">
            <polygon v-for="(r, i) in radar.rings" :key="'r' + i" :points="r" fill="none" stroke="#e2e8f0" />
            <line v-for="(a, i) in radar.axes" :key="'a' + i" :x1="a.x1" :y1="a.y1" :x2="a.x2" :y2="a.y2" stroke="#e2e8f0" />
            <polygon :points="radar.pts" fill="rgba(79,70,229,.18)" stroke="#4f46e5" stroke-width="2" />
            <circle v-for="(d, i) in radar.dots" :key="'d' + i" :cx="d.x" :cy="d.y" r="2.8" fill="#4f46e5" />
            <text v-for="(l, i) in radar.labels" :key="'l' + i" :x="l.x" :y="l.y" text-anchor="middle" font-size="10" fill="#64748b">{{ l.text }}</text>
          </svg>
        </div>
        <div>
          <div v-for="d in dims" :key="d.code" class="kv-row">
            <span class="k"><b>{{ d.code }} {{ d.name }}</b> <span class="small muted">{{ d.desc }}</span></span>
            <span class="v"><b>{{ result.scores[d.code] }}</b></span>
          </div>
        </div>
      </div>

      <h3 style="margin-top: 12px">匹配的岗位方向 <span class="hint">按角色对应的 RIASEC 两维均值</span></h3>
      <div v-for="(h, i) in result.hints.slice(0, 3)" :key="h.rid" class="sugg-row">
        <span class="badge" :class="i === 0 ? 'ok' : 'info'">{{ h.dims.join("+") }}</span>
        <span class="s-text"><b>{{ h.name }}</b></span>
        <span class="conf">{{ h.score }} 分</span>
      </div>

      <div style="margin-top: 12px; display: flex; gap: 8px">
        <button class="btn primary small" @click="save">保存测评结果</button>
        <button class="btn ghost small" @click="retake">重新测评</button>
      </div>
      <p class="small muted" style="margin: 8px 0 0">RIASEC 是兴趣偏好，不等于能力；实际岗位安排以技能证据 + 上级/评委确认为准。</p>
    </div>
  </div>
</template>

<style>
.q-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; }
.q-row { display: flex; align-items: center; gap: 8px; font-size: 12.5px; padding: 3px 0; border-bottom: 1px dashed #eef2f7; }
.q-row .q-text { flex: 1; }
.q-row select { width: 132px; }
</style>
