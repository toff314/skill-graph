<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const KIND_LABEL = { skill: "技能", knowledge: "知识", tech: "技术" };

const store = useAppStore();
const D = computed(() => store.data || {});
const perms = computed(() => {
  const r = ((D.value && D.value.rbacRoles) || []).find((x) => x.id === store.role);
  return (r && r.perms) || [];
});
const canSkill = computed(() => perms.value.includes("*") || perms.value.includes("skill:write"));

const overview = ref(null);
const roleId = ref("");
const baseline = ref(null);
const anchors = ref(null);
const sub = ref("baseline");
const busy = ref(false);
const picked = ref([]);
const confirmOpen = ref(false);

const roles = computed(() => (overview.value && overview.value.roles) || []);
const curRole = computed(() => roles.value.find((r) => r.id === roleId.value) || null);
const pickedItems = computed(() => ((baseline.value && baseline.value.diffs) || []).filter((d) => picked.value.includes(d.skillId)));

async function loadOverview() {
  overview.value = await api.onetOverview();
  if (!roleId.value && roles.value.length) roleId.value = roles.value[0].id;
}

async function loadBaseline() {
  if (!roleId.value) return;
  baseline.value = await api.onetBaseline(roleId.value);
  picked.value = (baseline.value.diffs || []).map((d) => d.skillId);
}

async function loadAnchors() {
  anchors.value = await api.onetAnchors();
}

onMounted(async () => {
  busy.value = true;
  try {
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "O*NET 加载失败", "error");
  } finally {
    busy.value = false;
  }
});

watch(roleId, async (v, old) => {
  if (!old) return; // 首次赋值由 onMounted 的 loadBaseline 负责，避免首屏重复请求
  try {
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "基线加载失败", "error");
  }
});

watch(sub, async (v) => {
  if (v === "anchors" && !anchors.value) {
    try {
      await loadAnchors();
    } catch (e) {
      store.toast(e.message || "锚点加载失败", "error");
    }
  }
});

function openConfirm() {
  if (!picked.value.length) return;
  confirmOpen.value = true;
}

async function apply() {
  confirmOpen.value = false;
  busy.value = true;
  try {
    const out = await api.onetApplyBaseline(roleId.value, picked.value);
    store.toast(`已合入：新增 ${out.added.length} / 提升 ${out.raised.length}`, "ok");
    await store.load();
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "合入失败", "error");
  } finally {
    busy.value = false;
  }
}

async function confirmAnchor(c) {
  busy.value = true;
  try {
    await api.onetConfirmAnchor({ skillId: c.skillId, soc: c.soc, element: c.element, kind: c.kind, source: c.source });
    store.toast(`已确认锚点：${c.skillId} ${c.skill} ← ${c.soc}`, "ok");
    await loadAnchors();
    await loadOverview();
    await loadBaseline();
  } catch (e) {
    store.toast(e.message || "确认失败", "error");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>O*NET 基准 <span class="hint">O*NET 31.1 离线库 · CC BY 4.0</span></h1>
        <p class="sub" v-if="overview">
          {{ overview.stats.occupations }} 个职业 · {{ overview.stats.skills }} 技能要素 · {{ overview.stats.knowledge }} 知识要素 ·
          {{ overview.stats.tech }} 技术工具 · {{ overview.stats.tasks }} 任务
          <span class="muted">（数据来源 onetonline.org，CC BY 4.0）</span>
        </p>
      </div>
    </div>

    <div class="tabs" style="margin-bottom: 10px" v-if="roles.length">
      <button v-for="r in roles" :key="r.id" class="tab-btn" :class="{ active: roleId === r.id }" @click="roleId = r.id">
        {{ r.name }} <span class="hint">· 差异 {{ r.diffs }}</span>
      </button>
    </div>

    <div class="tabs" style="margin-bottom: 12px">
      <button class="tab-btn" :class="{ active: sub === 'baseline' }" @click="sub = 'baseline'">岗位基线</button>
      <button class="tab-btn" :class="{ active: sub === 'anchors' }" @click="sub = 'anchors'">技能锚点候选</button>
    </div>

    <!-- 岗位基线 -->
    <template v-if="sub === 'baseline' && baseline">
      <div class="card">
        <h3>
          {{ baseline.soc.code }} {{ baseline.soc.title }}
          <span class="hint">O*NET 岗位基线 vs 我方岗位技能矩阵（{{ curRole ? curRole.name : baseline.role.name }}）</span>
        </h3>
        <p class="small muted" style="margin: 0 0 10px">{{ baseline.soc.description }}</p>
        <table class="dict-table">
          <thead>
            <tr>
              <th style="width: 30px"></th>
              <th>O*NET 要素</th>
              <th>类型</th>
              <th>重要度 / 等级</th>
              <th>基线</th>
              <th>对齐技能</th>
              <th>我方</th>
              <th>动作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(it, i) in baseline.items" :key="i">
              <td>
                <input v-if="canSkill && (it.action === 'add' || it.action === 'raise')" type="checkbox" :value="it.skillId" v-model="picked" />
              </td>
              <td>{{ it.element }}</td>
              <td><span class="badge info">{{ KIND_LABEL[it.kind] }}</span></td>
              <td>
                <template v-if="it.kind === 'tech'">
                  <span v-if="it.hot" class="badge warn">Hot</span>
                  <span v-if="it.demand" class="badge ok">In Demand</span>
                </template>
                <template v-else>{{ it.importance }} / {{ it.level }}</template>
              </td>
              <td>L{{ it.baseline }}</td>
              <td>{{ it.skillId ? `${it.skillId} ${it.skill}` : "未对齐" }}</td>
              <td>{{ it.ours > 0 ? "L" + it.ours : "—" }}</td>
              <td>
                <span v-if="it.action === 'add'" class="badge warn">新增</span>
                <span v-else-if="it.action === 'raise'" class="badge danger">提升</span>
                <span v-else-if="it.action === 'keep'" class="badge ok">已满足</span>
                <span v-else class="small muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="inline-actions" style="margin-top: 10px" v-if="canSkill">
          <button class="btn primary small" :disabled="busy || !picked.length" @click="openConfirm">合入所选（{{ picked.length }}）</button>
          <span class="hint">只升不降：合入写 roleReqs，并记一条审计 onet.baseline.apply</span>
        </div>
      </div>
    </template>

    <!-- 技能锚点候选 -->
    <template v-if="sub === 'anchors' && anchors">
      <div class="card">
        <h3>
          技能锚点候选
          <span class="hint">规则同名 / 中文词表命中；COE 确认后写入 skill.refs 并用于基线对比</span>
        </h3>
        <p v-if="!anchors.candidates.length" class="empty">没有候选锚点了 —— 技能名与 O*NET 要素没有规则命中。</p>
        <table v-else class="dict-table">
          <thead>
            <tr><th>技能</th><th>候选锚点（SOC · 要素）</th><th>来源</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="(c, i) in anchors.candidates" :key="i">
              <td>{{ c.skillId }} {{ c.skill }}</td>
              <td>
                {{ c.soc }} {{ c.title }} · {{ c.element }}
                <span class="badge info">{{ KIND_LABEL[c.kind] }}</span>
                <span v-if="c.hot" class="badge warn">Hot</span>
                <span v-if="c.demand" class="badge ok">In Demand</span>
              </td>
              <td>{{ c.source === "rule" ? "规则" : c.source }}</td>
              <td>
                <button v-if="canSkill" class="btn primary small" :disabled="busy" @click="confirmAnchor(c)">确认</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="card" v-if="anchors.confirmed.length">
        <h3>已确认锚点 <span class="hint">已写入 skill.refs</span></h3>
        <table class="dict-table">
          <thead>
            <tr><th>技能</th><th>SOC</th><th>要素</th><th>类型</th><th>确认人</th><th>时间</th></tr>
          </thead>
          <tbody>
            <tr v-for="(a, i) in anchors.confirmed" :key="i">
              <td>{{ a.skillId }} {{ a.skill }}</td>
              <td>{{ a.soc }} {{ a.title }}</td>
              <td>{{ a.element }}</td>
              <td>{{ KIND_LABEL[a.kind] }}</td>
              <td>{{ a.by }}</td>
              <td class="small muted">{{ a.at }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 确认弹窗 -->
    <div v-if="confirmOpen" class="modal-mask" @click.self="confirmOpen = false">
      <div class="modal" style="width: 440px">
        <h3>合入岗位基线（{{ curRole ? curRole.name : "" }}）</h3>
        <p class="small muted">只升不降：以下技能写入 roleReqs 岗位技能矩阵。</p>
        <ul class="small">
          <li v-for="it in pickedItems" :key="it.skillId">
            {{ it.action === "add" ? "新增" : "提升" }} {{ it.skillId }} {{ it.skill }} → L{{ it.baseline }}
          </li>
        </ul>
        <div class="modal-actions">
          <button class="btn" @click="confirmOpen = false">取消</button>
          <button class="btn primary" :disabled="busy" @click="apply">确认合入</button>
        </div>
      </div>
    </div>
  </div>
</template>
