<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { levelOf } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);

const SKILL_TYPES = ["技术", "知识", "技能"]; // O*NET 三型：Software Skills / Knowledge / Skills
const q = ref("");
const cat = ref("all");
const type = ref("all");
const sel = ref(null);

const list = computed(() => {
  const kw = q.value.trim().toLowerCase();
  return D.value.skills.filter(
    (s) =>
      (cat.value === "all" || s.cat === cat.value) &&
      (type.value === "all" || s.type === type.value) &&
      (!kw || s.name.toLowerCase().includes(kw) || s.id.toLowerCase().includes(kw) || s.def.toLowerCase().includes(kw))
  );
});
const selected = computed(() => (sel.value ? D.value.skills.find((s) => s.id === sel.value) : null));
const owners = (id) => D.value.people.filter((p) => levelOf(p, id) > 0).length;

const candidates = computed(() => D.value.skillCandidates || []);
const canReview = computed(() => ["coe", "admin"].includes(store.role));
const showApprove = ref(false);
const approveTarget = ref(null);
const approveForm = ref({ name: "", cat: "", def: "" });

function openApprove(c) {
  approveTarget.value = c;
  approveForm.value = { name: c.name, cat: c.cat || D.value.categories[0], def: "" };
  showApprove.value = true;
}
async function submitApprove() {
  const body = { name: approveForm.value.name.trim(), cat: approveForm.value.cat, def: approveForm.value.def.trim() };
  if (!body.def) return store.toast("请填写技能定义", "error");
  const out = await store.run(() => api.approveSkillCandidate(approveTarget.value.id, body), "已通过，技能已入词典");
  if (out) {
    showApprove.value = false;
    sel.value = out.id;
  }
}
async function rejectCandidate(c) {
  if (!confirm(`忽略候选技能「${c.name}」？`)) return;
  await store.run(() => api.rejectSkillCandidate(c.id), "已忽略");
}

const showModal = ref(false);
const editingId = ref(null);
const form = ref({ name: "", cat: "云安全", def: "", type: "技术" });

function openAdd() {
  editingId.value = null;
  form.value = { name: "", cat: D.value.categories[0] || "云安全", def: "", type: "技术" };
  showModal.value = true;
}
function openEdit() {
  if (!selected.value) return;
  editingId.value = selected.value.id;
  form.value = { name: selected.value.name, cat: selected.value.cat, def: selected.value.def, type: selected.value.type || "技术" };
  showModal.value = true;
}
async function save() {
  const body = { name: form.value.name.trim(), cat: form.value.cat, def: form.value.def.trim(), type: form.value.type };
  if (!body.name || !body.def) return store.toast("名称和定义必填", "error");
  if (editingId.value) {
    const out = await store.run(() => api.updateSkill(editingId.value, body), "技能已更新");
    if (out) showModal.value = false;
  } else {
    const out = await store.run(() => api.createSkill(body), "技能已创建");
    if (out) {
      showModal.value = false;
      sel.value = out.id;
    }
  }
}
async function removeSkill() {
  if (!selected.value) return;
  if (!confirm(`确定删除技能「${selected.value.name}」？`)) return;
  const out = await store.run(() => api.deleteSkill(selected.value.id), "技能已删除");
  if (out) sel.value = null;
}

// 技能标准治理：同义词去重 / AI 补全 def+levels / COE 确认
const standardizing = ref(false);
async function runDedupe() {
  const out = await store.run(() => api.dedupeSkills());
  if (out) {
    const msg = out.merged.length ? `已合并：${out.merged.map(([a, b]) => `${a}→${b}`).join("、")}` : "没有发现重复技能";
    store.toast(msg, "ok");
  }
}
async function runStandardize() {
  standardizing.value = true;
  try {
    const out = await store.run(() => api.standardizeSkills());
    if (out) {
      const ok = out.mode === "llm";
      store.toast(ok ? `AI 已补全 ${out.updated} 个技能${out.model ? " · " + out.model : ""}` : out.message || "未补全", ok ? "ok" : "error");
    }
  } finally {
    standardizing.value = false;
  }
}
async function verifySkill() {
  if (!selected.value) return;
  await store.run(() => api.verifySkill(selected.value.id), "已确认标准");
}

// 手动合并重复技能：把当前选中技能并入 mergeTarget（人员技能 / 岗位矩阵 / 项目需求引用一起迁过去）
const mergeTarget = ref("");
async function mergeSelected() {
  if (!selected.value || !mergeTarget.value) return;
  const keep = D.value.skills.find((s) => s.id === mergeTarget.value);
  if (!confirm(`把「${selected.value.name}」合并到「${keep ? keep.name : mergeTarget.value}」？\n人员技能 / 岗位矩阵 / 项目需求 / 成长记录里的引用都会迁过去。`)) return;
  const fromId = selected.value.id;
  const out = await store.run(() => api.mergeSkills(mergeTarget.value, [fromId]));
  if (out) {
    mergeTarget.value = "";
    sel.value = out.keep;
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <div><h1>技能词典</h1></div>
      <div class="inline-actions">
        <button class="btn ghost small" @click="runDedupe">去重合并</button>
        <button class="btn ghost small" :disabled="standardizing" @click="runStandardize">{{ standardizing ? "AI 补全中…" : "AI 补全标准" }}</button>
        <button class="btn primary" @click="openAdd">+ 新增技能</button>
      </div>
    </div>

    <div v-if="candidates.length" class="card" style="margin-bottom: 14px">
      <h3>技能候选</h3>
      <div v-for="c in candidates" :key="c.id" class="sugg-card">
        <span class="badge warn">{{ c.name }}</span>
        <span class="tag">{{ c.cat }}</span>
        <span class="grow small">{{ c.reason }}</span>
        <small class="muted">{{ c.source }}</small>
        <template v-if="canReview">
          <button class="btn primary small" @click="openApprove(c)">审核通过</button>
          <button class="btn ghost small" @click="rejectCandidate(c)">忽略</button>
        </template>
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <input v-model="q" type="search" placeholder="搜索技能名 / 编号 / 定义…" style="width: 260px" />
        <select v-model="cat">
          <option value="all">全部类别</option>
          <option v-for="c in D.categories" :key="c" :value="c">{{ c }}</option>
        </select>
        <select v-model="type">
          <option value="all">全部类型</option>
          <option v-for="t in SKILL_TYPES" :key="t" :value="t">{{ t }}</option>
        </select>
        <span class="spacer"></span>
        <span class="small muted">共 {{ list.length }} 个技能</span>
      </div>

      <table class="dict-table">
        <thead>
          <tr>
            <th>编号</th><th>技能名称</th><th>类别</th><th>类型</th><th>定义</th><th>来源</th><th>人数</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in list" :key="s.id" :class="{ sel: sel === s.id }" @click="sel = s.id">
            <td class="mono">{{ s.id }}</td>
            <td><b>{{ s.name }}</b></td>
            <td><span class="tag">{{ s.cat }}</span></td>
            <td><span class="tag">{{ s.type || "—" }}</span></td>
            <td class="small muted">{{ s.def }}</td>
            <td><span v-for="x in s.src || []" :key="x" class="tag">{{ x }}</span></td>
            <td>{{ owners(s.id) }}</td>
          </tr>
        </tbody>
      </table>

      <div v-if="selected" class="mt14">
        <h3>
          {{ selected.name }} <span class="tag">{{ selected.type || "—" }}</span> <span class="mono">{{ selected.id }}</span>
          <button class="btn ghost small" @click="openEdit">编辑</button>
          <button class="btn danger small" @click="removeSkill">删除</button>
        </h3>
        <p class="small muted" style="margin: 0 0 6px">
          {{ selected.def }}
          <span v-if="(selected.aliases || []).length"> · 别名：{{ selected.aliases.join("、") }}</span>
        </p>
        <div v-for="l in D.levels" :key="l.n" class="lv-desc"><b>{{ l.name }}</b><span>{{ (selected.levels && selected.levels[l.n - 1]) || l.desc }}</span></div>
        <div class="small muted" style="margin-top: 6px">来源：{{ (selected.src || []).join(" / ") }}</div>
        <div v-if="selected.refs && selected.refs.length" class="mt14">
          <h3 style="margin-bottom: 6px">定义依据</h3>
          <div v-for="(r, i) in selected.refs" :key="i" class="kv-row">
            <span class="k"><span class="tag">{{ r.t }}</span></span>
            <span class="v small">
              {{ r.text }}
              <a v-if="r.url" :href="r.url" target="_blank" rel="noreferrer" class="muted">↗</a>
            </span>
          </div>
        </div>
        <div class="small muted" style="margin-top: 6px">
          <template v-if="selected.verified">
            校验：<span class="badge ok">已确认</span> {{ selected.verifiedAt || "" }}
          </template>
          <template v-else>
            校验：<span class="badge warn">待 COE 确认</span>
            <button class="btn primary small" @click="verifySkill">确认标准</button>
          </template>
          <span v-if="selected.standardizedBy"> · AI 补全 {{ selected.standardizedAt || "" }}</span>
        </div>
        <div class="small" style="margin-top: 8px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap">
          <span class="muted">重复技能？合并到：</span>
          <select v-model="mergeTarget" style="max-width: 220px">
            <option value="">选择要并入的技能…</option>
            <option v-for="s in D.skills.filter((x) => selected && x.id !== selected.id)" :key="s.id" :value="s.id">{{ s.name }}（{{ s.id }}）</option>
          </select>
          <button class="btn ghost small" :disabled="!mergeTarget || store.busy" @click="mergeSelected">合并入该技能</button>
        </div>
      </div>
    </div>

    <div v-if="showModal" class="modal-mask" @click.self="showModal = false">
      <div class="modal">
        <h3>{{ editingId ? "编辑技能" : "新增技能" }}</h3>
        <div class="form-row"><label>技能名称</label><input v-model="form.name" placeholder="例如：容器镜像安全" /></div>
        <div class="form-row">
          <label>类别</label>
          <select v-model="form.cat">
            <option v-for="c in D.categories" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="form-row">
          <label>类型（O*NET 三型）</label>
          <select v-model="form.type">
            <option v-for="t in SKILL_TYPES" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div class="form-row"><label>一句话定义</label><textarea v-model="form.def" rows="2"></textarea></div>
        <div class="modal-actions">
          <button class="btn" @click="showModal = false">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="save">保存</button>
        </div>
      </div>
    </div>

    <div v-if="showApprove" class="modal-mask" @click.self="showApprove = false">
      <div class="modal">
        <h3>审核通过：{{ approveTarget ? approveTarget.name : "" }}</h3>
        <div class="form-row"><label>技能名称</label><input v-model="approveForm.name" /></div>
        <div class="form-row">
          <label>类别</label>
          <select v-model="approveForm.cat">
            <option v-for="c in D.categories" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="form-row"><label>一句话定义 <span class="muted">（必填，入库后不可为空）</span></label><textarea v-model="approveForm.def" rows="2"></textarea></div>
        <div class="modal-actions">
          <button class="btn" @click="showApprove = false">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="submitApprove">通过并入库</button>
        </div>
      </div>
    </div>
  </div>
</template>
