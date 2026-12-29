<script setup>
import { computed } from "vue";
import { useAppStore } from "../store.js";
import { roleName, skillOf, levelOf } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);

const st = computed(() => {
  let verified = 0;
  let pending = 0;
  let self = 0;
  const covered = new Set();
  D.value.people.forEach((p) =>
    Object.entries(p.skills || {}).forEach(([sid, s]) => {
      if (s.status === "verified") {
        verified++;
        covered.add(sid);
      } else if (s.status === "pending") pending++;
      else if (s.status === "self") self++;
    })
  );
  return {
    people: D.value.people.length,
    skills: D.value.skills.length,
    verified,
    pending,
    self,
    covered: covered.size,
    coverage: Math.round((covered.size / D.value.skills.length) * 100),
  };
});

const gaps = computed(() => {
  const rows = [];
  for (const r of D.value.roles) {
    const members = D.value.people.filter((p) => p.role === r.id);
    for (const [sid, min] of D.value.roleReqs[r.id] || []) {
      const ok = members.filter((p) => levelOf(p, sid) >= min).length;
      if (ok < members.length) rows.push({ role: r.name, sid, min, ok, total: members.length, pct: ok / members.length });
    }
  }
  return rows.sort((a, b) => a.pct - b.pct || a.min - b.min).slice(0, 5);
});

const stages = computed(() => D.value.perf.stages);
const pending = computed(() => D.value.perf.skillSuggestions.filter((s) => s.status === "pending").slice(0, 4));
const cls = { done: "done", doing: "doing", todo: "todo" };

const roleDef = computed(
  () => (D.value.rbacRoles || []).find((r) => r.id === store.role) || { name: store.role, portal: "", desc: "", pages: [] }
);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>概览</h1>
        <p class="sub">{{ D.meta.org }} · {{ D.meta.period }}</p>
      </div>
      <div class="right">
        <RouterLink class="btn ghost" to="/profile">我的技能档案 →</RouterLink>
      </div>
    </div>

    <div class="card" style="margin-bottom: 14px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap">
      <span class="badge info">{{ roleDef.portal }}</span>
      <b>{{ roleDef.name }}</b>
      <span class="small muted">{{ roleDef.desc }}</span>
      <span class="small muted" style="margin-left: auto">可访问：{{ (roleDef.pages || []).join(" / ") }}</span>
    </div>

    <div class="kpis">
      <div class="card kpi"><div class="kpi-label">团队成员</div><div class="num">{{ st.people }}</div><div class="kpi-note">试点样例（化名）</div></div>
      <div class="card kpi"><div class="kpi-label">技能条目</div><div class="num">{{ st.skills }}</div><div class="kpi-note">{{ D.categories.length }} 个类别</div></div>
      <div class="card kpi"><div class="kpi-label">已认证技能</div><div class="num">{{ st.verified }}</div><div class="kpi-note">待确认 {{ st.pending }} · 自评 {{ st.self }}</div></div>
      <div class="card kpi"><div class="kpi-label">技能覆盖率</div><div class="num">{{ st.coverage }}%</div><div class="kpi-note">{{ st.covered }}/{{ st.skills }} 项技能有人掌握</div></div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <h3>证据来源 <span class="hint">不是维度越多越好：每项技能 2–3 类独立证据交叉验证即可</span></h3>
      <div class="src-grid">
        <div v-for="s in D.meta.evidenceSources || []" :key="s.id" class="src-item">
          <div class="src-top">
            <b>{{ s.name }}</b>
            <span class="badge" :class="['已接入', '已统计'].includes(s.status) ? 'ok' : 'muted'">{{ s.status }}</span>
          </div>
          <small>{{ s.use }}</small>
          <small class="src-count">{{ s.count }} · 强度：{{ s.strength }}</small>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>绩效闭环进度</h3>
        <div class="loop">
          <div v-for="s in stages" :key="s.k" class="loop-step" :class="cls[s.status]">
            <div class="ls-name"><span class="dot"></span>{{ s.name }}</div>
            <div class="ls-desc">{{ s.desc }}</div>
          </div>
        </div>
        <p class="small muted" style="margin: 10px 0 0">现有系统只有「目标制定 → 考核」两步；补上「过程管理 + 复盘」才是闭环。</p>
      </div>
      <div class="card">
        <h3>待确认的技能证据 <span class="hint">AI / 规则抽取</span></h3>
        <div v-for="s in pending" :key="s.id" class="sugg-item">
          <span class="badge warn">待确认</span>
          <span>{{ s.from }} <span class="arrow">→</span> <b>{{ s.to }}</b></span>
        </div>
        <p v-if="!pending.length" class="empty">没有待确认的证据</p>
      </div>
    </div>

    <div class="grid-2 even mt14">
      <div class="card">
        <h3>进行中的项目</h3>
        <div v-for="p in D.projects" :key="p.id" class="proj-row">
          <span class="pname">{{ p.name }}</span>
          <span class="badge muted">{{ p.status }}</span>
          <span class="pneed">{{ (p.need || []).map((n) => skillOf(D, n.skill).name + "×" + n.count).join(" · ") || "未填写需求" }}</span>
        </div>
      </div>
      <div class="card">
        <h3>岗位技能缺口 Top {{ gaps.length }}</h3>
        <div v-for="g in gaps" :key="g.role + g.sid" class="gap-row">
          <span>{{ g.role }} · {{ skillOf(D, g.sid).name }} ≥ L{{ g.min }}</span>
          <span class="gp">{{ g.ok }}/{{ g.total }} 达标</span>
        </div>
      </div>
    </div>
  </div>
</template>
