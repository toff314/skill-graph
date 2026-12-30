<script setup>
import { computed, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { roleName, skillOf, levelOf, matchPerson, computeGaps } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const worklogName = computed(() => ((D.value.meta.evidenceSources || []).find((s) => s.id === "tengyun") || {}).name || "工时");

const projectId = ref("P-CLOUD");
const EMPTY_PROJECT = { id: "", name: "", status: "", description: "", need: [], team: [] };
const project = computed(() => D.value.projects.find((p) => p.id === projectId.value) || D.value.projects[0] || EMPTY_PROJECT);

watch(
  () => D.value.projects,
  (list) => {
    if (list.length && !list.some((p) => p.id === projectId.value)) projectId.value = list[0].id;
  },
  { immediate: true }
);

const team = computed(() => project.value.team || []);
const teamPeople = computed(() => D.value.people.filter((p) => team.value.includes(p.id)));

const ranked = computed(() =>
  D.value.people
    .map((p) => ({ p, m: matchPerson(p, project.value.need || []) }))
    .sort((a, b) => b.m.score - a.m.score || a.p.load - b.p.load || a.p.id.localeCompare(b.p.id))
);

const gap = computed(() => computeGaps(project.value.need || [], teamPeople.value));

const STATUS_OPTIONS = ["规划中", "进行中", "预研", "已结束"];

// ----- project create / edit -----
const showProjectModal = ref(false);
const editingId = ref(null);
const projectForm = ref({ name: "", status: "进行中", description: "" });

function openCreate() {
  editingId.value = null;
  projectForm.value = { name: "", status: "进行中", description: "" };
  showProjectModal.value = true;
}
function openEdit() {
  editingId.value = project.value.id;
  projectForm.value = {
    name: project.value.name,
    status: project.value.status || "进行中",
    description: project.value.description || "",
  };
  showProjectModal.value = true;
}
async function saveProject() {
  const body = {
    name: projectForm.value.name.trim(),
    status: projectForm.value.status,
    description: projectForm.value.description || "",
  };
  if (!body.name) return store.toast("项目名称必填", "error");
  if (editingId.value) {
    const out = await store.run(() => api.updateProject(editingId.value, body), "项目已更新");
    if (out) showProjectModal.value = false;
  } else {
    const out = await store.run(() => api.createProject(body), "项目已创建");
    if (out) {
      showProjectModal.value = false;
      projectId.value = out.id;
    }
  }
}
async function removeProject() {
  if (!confirm(`确定删除项目「${project.value.name}」？`)) return;
  await store.run(() => api.deleteProject(project.value.id), "项目已删除");
}

// ----- needs editing -----
async function saveNeeds() {
  await store.run(() => api.updateNeeds(project.value.id, project.value.need || []), "需求已保存");
}
function addNeed() {
  const first = (D.value.skills && D.value.skills[0] && D.value.skills[0].id) || "";
  (project.value.need || (project.value.need = [])).push({ skill: first, min: 2, count: 1 });
  saveNeeds();
}
const inNeed = (sid) => (project.value.need || []).some((n) => n.skill === sid);
function delNeed(i) {
  project.value.need.splice(i, 1);
  saveNeeds();
}
function onNeedChange() {
  saveNeeds();
}

// ----- AI suggest -----
const aiLoading = ref(false);
const aiResult = ref(null);
async function runAi() {
  aiLoading.value = true;
  aiResult.value = null;
  try {
    aiResult.value = await api.aiSuggest(project.value.id);
    store.toast(`AI 拆解完成（${aiResult.value.mode === "llm" ? "模型" : "规则"}）`, "ok");
  } catch (e) {
    store.toast(e.message || "AI 拆解失败", "error");
  } finally {
    aiLoading.value = false;
  }
}
function addSuggestion(s) {
  const need = project.value.need || (project.value.need = []);
  if (need.some((n) => n.skill === s.skill)) {
    store.toast("该技能已在需求中", "default");
    return;
  }
  need.push({ skill: s.skill, min: s.min, count: s.count });
  saveNeeds();
}
function addAllSuggestions() {
  if (!aiResult.value) return;
  const need = project.value.need || (project.value.need = []);
  let n = 0;
  for (const s of aiResult.value.suggestions || []) {
    if (need.some((x) => x.skill === s.skill)) continue;
    need.push({ skill: s.skill, min: s.min, count: s.count });
    n++;
  }
  if (!n) return store.toast("AI 建议的技能都已经在需求里了", "default");
  saveNeeds();
}
async function submitCandidate(n) {
  await store.run(
    () => api.addSkillCandidate({ name: n.name, cat: n.cat, reason: n.reason, source: "项目 AI 拆解：" + project.value.name }),
    "已提交技能候选（待 COE 审核）"
  );
}

// ----- team -----
async function addMember(pid) {
  await store.run(() => api.updateTeam(project.value.id, [...team.value, pid]), "已加入组队");
}
async function removeMember(pid) {
  await store.run(() => api.updateTeam(project.value.id, team.value.filter((x) => x !== pid)), "已移出组队");
}
async function autoPick() {
  const out = await store.run(() => api.autoPick(project.value.id, team.value).then((r) => api.updateTeam(project.value.id, r.team)), "已一键推荐");
  if (out) store.toast(`组队现有 ${out.team.length} 人`, "ok");
}

// ----- Boss 战（项目 = 打 Boss）-----
const boss = ref(null);
const bossLoading = ref(false);
async function loadBoss() {
  const id = project.value && project.value.id;
  if (!id) return;
  try {
    boss.value = await api.bossStats(id);
  } catch {
    boss.value = null;
  }
}
watch(
  () => [projectId.value, JSON.stringify(project.value.need || []), (project.value.team || []).join(","), project.value.status],
  loadBoss,
  { immediate: true }
);
async function finishBoss() {
  if (!confirm(`结项并击杀 Boss「${project.value.name}」？参与成员将获得技能经验。`)) return;
  bossLoading.value = true;
  try {
    const out = await store.run(() => api.finishBoss(project.value.id));
    if (out) {
      store.toast(`Boss 已击杀！${out.rewards.length} 人获得经验`, "ok");
      await loadBoss();
    }
  } finally {
    bossLoading.value = false;
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <div><h1>排兵布阵</h1><p class="sub">按项目技能需求匹配候选 · 结合{{ worklogName }}负荷（匹配度 − 负荷惩罚）</p></div>
      <div class="inline-actions">
        <select v-model="projectId">
          <option v-for="x in D.projects" :key="x.id" :value="x.id">{{ x.name }} · {{ x.status }}</option>
        </select>
        <button class="btn ghost small" @click="openCreate">+ 新建项目</button>
        <button class="btn ghost small" :disabled="!D.projects.length" @click="openEdit">编辑</button>
        <button class="btn danger small" :disabled="!D.projects.length" @click="removeProject">删除</button>
      </div>
    </div>

    <div v-if="!D.projects.length" class="card" style="margin-bottom: 14px">
      <span class="small muted">还没有项目 —— 点右上角「+ 新建项目」开始（项目 → 技能需求 → 匹配候选 → 组队）。</span>
    </div>
    <div v-else class="card" style="margin-bottom: 14px">
      <div class="small muted">
        项目描述：{{ project.description || "（无）" }}
      </div>
    </div>

    <div v-if="boss" class="card" style="margin-bottom: 14px">
      <h3>
        Boss 战 · {{ project.name }}
        <span class="badge" :class="boss.killed ? 'ok' : boss.ratio >= 1 ? 'info' : 'warn'">
          {{ boss.killed ? "已击杀" : boss.ratio >= 1 ? "战力足够 · 可击杀" : "战力不足" }}
        </span>
        <button v-if="!boss.killed" class="btn danger small" :disabled="bossLoading" @click="finishBoss">结项 · 击杀 Boss</button>
      </h3>
      <div class="bar" style="height: 14px"><i :style="{ width: (boss.maxHp ? Math.round((boss.hp / boss.maxHp) * 100) : 0) + '%' }" style="background: #dc2626"></i></div>
      <div class="small muted" style="margin-top: 4px">
        Boss 血量 {{ boss.hp }} / {{ boss.maxHp }} · 队伍战力 {{ boss.teamPower }}（战力比 {{ boss.ratio }} · ≥ 1 可击杀）
      </div>
      <div v-if="boss.gaps.length" class="gap-box" style="margin-top: 8px">
        <span v-for="g in boss.gaps" :key="g.skill" class="badge danger">{{ skillOf(D, g.skill).name }} 需 {{ g.need }} 分 / 队内最高 {{ g.best }}</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>
          项目技能需求
          <button class="btn ghost small" @click="addNeed">+ 新增需求</button>
          <button class="btn primary small" :disabled="aiLoading" @click="runAi">
            {{ aiLoading ? "AI 拆解中…" : "AI 拆解项目 → 技能需求" }}
          </button>
        </h3>
        <div v-if="!project.need || !project.need.length" class="empty">还没有需求，点「+ 新增需求」或「AI 拆解」</div>
        <div v-for="(n, i) in project.need || []" :key="i" class="need-row">
          <select v-model="n.skill" @change="onNeedChange">
            <option v-for="s in D.skills" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
          <select v-model.number="n.min" @change="onNeedChange">
            <option v-for="l in 5" :key="l" :value="l">L{{ l }}</option>
          </select>
          <input v-model.number="n.count" type="number" min="1" max="9" @change="onNeedChange" />
          <button class="btn ghost small" @click="delNeed(i)">删</button>
        </div>

        <div v-if="aiResult" style="margin-top: 12px; border-top: 1px dashed #e2e8f0; padding-top: 10px">
          <div class="small muted" style="margin-bottom: 6px; display: flex; align-items: center; gap: 8px">
            <span>
              AI 拆解结果（{{ aiResult.mode === "llm" ? "模型 " + (aiResult.model || "") : "规则" }}）
              <span v-if="aiResult.error"> · 已降级：{{ aiResult.error }}</span>
            </span>
            <button
              v-if="(aiResult.suggestions || []).some((s) => !inNeed(s.skill))"
              class="btn primary small"
              @click="addAllSuggestions"
            >
              全部加入（{{ (aiResult.suggestions || []).filter((s) => !inNeed(s.skill)).length }}）
            </button>
          </div>
          <div v-for="(s, i) in aiResult.suggestions" :key="i" class="sugg-card">
            <span class="badge info">{{ skillOf(D, s.skill).name }} L{{ s.min }} × {{ s.count }}</span>
            <span class="grow small">{{ s.reason }}</span>
            <small v-if="s.confidence != null">置信度 {{ Math.round(s.confidence * 100) }}%</small>
            <button v-if="inNeed(s.skill)" class="btn ghost small" disabled>已加入</button>
            <button v-else class="btn primary small" @click="addSuggestion(s)">加入需求</button>
          </div>
          <div v-if="aiResult.newSkillCandidates && aiResult.newSkillCandidates.length" style="margin-top: 8px">
            <div class="small muted" style="margin-bottom: 4px">词典外候选（不属于现有词典，需 COE 审核后才可入需求）</div>
            <div v-for="(n, i) in aiResult.newSkillCandidates" :key="'n' + i" class="sugg-card">
              <span class="badge warn">{{ n.name }}</span>
              <span class="tag">{{ n.cat }}</span>
              <span class="grow small">{{ n.reason }}</span>
              <button class="btn ghost small" @click="submitCandidate(n)">提交 COE 审核</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <h3>组队清单 <span class="hint">{{ team.length }} 人</span></h3>
        <div v-if="!team.length" class="empty">还没有加入任何成员</div>
        <div v-for="id in team" :key="id" class="team-chip">
          <span class="avatar" style="width: 24px; height: 24px; font-size: 11px">{{ (D.people.find((p) => p.id === id) || {}).name?.[0] }}</span>
          <span class="grow">
            {{ (D.people.find((p) => p.id === id) || {}).name }}
            <span class="small muted">{{ roleName(D, (D.people.find((p) => p.id === id) || {}).role) }} · {{ (D.people.find((p) => p.id === id) || {}).load }}%</span>
          </span>
          <button class="btn ghost small" @click="removeMember(id)">移出</button>
        </div>
        <div v-if="gap.length" class="gap-box">
          <span v-for="g in gap" :key="g.skill" class="badge danger">{{ skillOf(D, g.skill).name }} ≥ L{{ g.min }} × {{ g.missing }}</span>
        </div>
        <div v-else-if="team.length" class="ok-box">技能需求已满足 ✓</div>
        <div style="margin-top: 10px"><button class="btn primary" @click="autoPick">一键推荐</button></div>
      </div>
    </div>

    <div class="card mt14">
      <h3>候选人员 <span class="hint">共 {{ ranked.length }} 人 · 按综合推荐排序</span></h3>
      <div v-for="{ p, m } in ranked" :key="p.id" class="cand" :class="{ in: team.includes(p.id) }">
        <div class="cand-info">
          <div class="avatar">{{ p.name[0] }}</div>
          <div><b>{{ p.name }}</b><small>{{ roleName(D, p.role) }} · 负荷 {{ p.load }}%</small></div>
        </div>
        <div class="cand-match">
          <div class="bar"><i :style="{ width: m.match + '%' }"></i></div>
          <span>{{ m.match }}%</span>
        </div>
        <div class="cand-skills">
          <span v-for="d in m.detail" :key="d.skill" class="badge" :class="d.ok ? 'ok' : 'no'">
            {{ skillOf(D, d.skill).name }} {{ d.have ? "L" + d.have : "—" }}/L{{ d.need }}
          </span>
        </div>
        <button v-if="!team.includes(p.id)" class="btn primary small" @click="addMember(p.id)">加入</button>
        <button v-else class="btn ghost small" @click="removeMember(p.id)">移出</button>
      </div>
    </div>

    <!-- 新建 / 编辑项目 -->
    <div v-if="showProjectModal" class="modal-mask" @click.self="showProjectModal = false">
      <div class="modal">
        <h3>{{ editingId ? "编辑项目" : "新建项目" }}</h3>
        <div class="form-row">
          <label>项目名称 <span class="muted">（必填）</span></label>
          <input v-model="projectForm.name" placeholder="例如：云安全平台 3.3.0" />
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>状态</label>
            <select v-model="projectForm.status">
              <option v-for="s in STATUS_OPTIONS" :key="s" :value="s">{{ s }}</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <label>项目描述 <span class="muted">（用于 AI 拆解技能需求）</span></label>
          <textarea v-model="projectForm.description" rows="4" placeholder="写清项目目标、范围、涉及技术栈…"></textarea>
        </div>
        <div class="modal-actions">
          <button class="btn" @click="showProjectModal = false">取消</button>
          <button class="btn primary" :disabled="store.busy || !projectForm.name.trim()" @click="saveProject">保存</button>
        </div>
      </div>
    </div>
  </div>
</template>
