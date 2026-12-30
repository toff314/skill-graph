<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { roleName, skillOf, levelOf, heatColor, STATUS_TXT, STATUS_CLS } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);

const cat = ref("all");
const role = ref("all");
const org = ref("all");
const cell = ref(null);

// 选中某组织节点时包含它的所有下级组织
const orgSet = computed(() => {
  const orgs = D.value.orgs || [];
  const out = new Set();
  const walk = (pid) => {
    for (const o of orgs) if ((o.parentId || null) === pid) { out.add(o.id); walk(o.id); }
  };
  out.add(org.value);
  walk(org.value);
  return out;
});

const people = computed(() =>
  D.value.people.filter((p) => (role.value === "all" || p.role === role.value) && (org.value === "all" || orgSet.value.has(p.orgId)))
);
// 只显示「当前筛选下的团队里有人掌握（level > 0）」的技能，否则表会越来越宽
const skills = computed(() =>
  D.value.skills.filter((s) => (cat.value === "all" || s.cat === cat.value) && people.value.some((p) => levelOf(p, s.id) > 0))
);
const gridStyle = computed(() => ({ gridTemplateColumns: `120px repeat(${skills.value.length}, 30px)` }));

const detail = computed(() => {
  if (!cell.value) return null;
  const p = D.value.people.find((x) => x.id === cell.value.pid);
  const s = p && p.skills && p.skills[cell.value.sid];
  if (!s) return null;
  return { p, s, sk: skillOf(D.value, cell.value.sid) };
});

function openCell(pid, sid) {
  cell.value = { pid, sid };
}
</script>

<template>
  <div>
    <div class="page-head"><div><h1>团队技能地图</h1><p class="sub">人 × 技能热力图 · 点击格子查看等级与证据</p></div></div>

    <div class="card">
      <div class="toolbar">
        <select v-model="cat">
          <option value="all">全部类别</option>
          <option v-for="c in D.categories" :key="c" :value="c">{{ c }}</option>
        </select>
        <select v-model="role">
          <option value="all">全部角色</option>
          <option v-for="r in D.roles" :key="r.id" :value="r.id">{{ r.name }}</option>
        </select>
        <select v-if="(D.orgs || []).length" v-model="org">
          <option value="all">全部组织</option>
          <option v-for="o in D.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <span class="spacer"></span>
        <span class="legend">
          L1 <i style="background: #e0e7ff"></i> L2 <i style="background: #c7d2fe"></i>
          L3 <i style="background: #a5b4fc"></i> L4 <i style="background: #818cf8"></i> L5 <i style="background: #4f46e5"></i>
        </span>
      </div>

      <div v-if="!skills.length" class="empty">当前筛选下还没有成员掌握任何技能</div>
      <div v-else class="heat-scroll">
        <div class="heat-grid" :style="gridStyle">
          <div class="hg-cell hg-head hg-name">成员 / 技能</div>
          <div v-for="s in skills" :key="s.id" class="hg-cell hg-head hg-skill" :title="s.name"><span>{{ s.name }}</span></div>
          <template v-for="p in people" :key="p.id">
            <div class="hg-cell hg-name">{{ p.name }}<small>{{ roleName(D, p.role) }}</small></div>
            <div
              v-for="s in skills"
              :key="p.id + s.id"
              class="hg-cell"
              :class="{ sel: cell && cell.pid === p.id && cell.sid === s.id }"
              :style="{ background: heatColor(levelOf(p, s.id)), color: levelOf(p, s.id) >= 4 ? '#fff' : '#334155' }"
              :title="`${p.name} · ${s.name} · L${levelOf(p, s.id)}`"
              @click="openCell(p.id, s.id)"
            >
              {{ levelOf(p, s.id) || "" }}
            </div>
          </template>
        </div>
      </div>

      <div v-if="detail" class="heat-detail">
        <b>{{ detail.p.name }} · {{ detail.sk.name }} · L{{ detail.s.level }}</b>
        <span class="badge" :class="STATUS_CLS[detail.s.status]">{{ STATUS_TXT[detail.s.status] }}</span>
        <div class="small muted" style="margin-top: 4px">
          <template v-if="detail.s.ev && detail.s.ev.length">
            <span v-for="(e, i) in detail.s.ev" :key="i">[{{ e.t }}] {{ e.text }}　</span>
          </template>
          <template v-else>
            <span class="small muted">🔒 无证据可见（仅本人 / HR / 管理员）</span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
