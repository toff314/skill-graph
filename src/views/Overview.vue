<script setup>
import { computed, ref, onMounted } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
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
      if ((s.level || 0) > 0) covered.add(sid);
      if (s.status === "verified") {
        verified++;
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
    coverage: D.value.skills.length ? Math.round((covered.size / D.value.skills.length) * 100) : 0,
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

const stages = computed(() => (D.value.perf && D.value.perf.stages) || []);
const pending = computed(() => ((D.value.perf && D.value.perf.skillSuggestions) || []).filter((s) => s.status === "pending").slice(0, 4));
const cls = { done: "done", doing: "doing", todo: "todo" };

const KIND_TXT = { collector: "个人采集", jd: "招聘 JD", reference: "基准数据" };
const installedPlugins = computed(() => (D.value.plugins || []).filter((p) => p.installed));
function configuredCount(p) {
  return (p.config || []).filter((c) => p.configured && p.configured[c.key]).length;
}

// 排行榜（XP 榜 · 可按组织筛选）
const leader = ref([]);
const leaderOrg = ref("");
async function loadLeader() {
  try {
    leader.value = await api.leaderboard(leaderOrg.value || undefined);
  } catch {
    leader.value = [];
  }
}
onMounted(loadLeader);
const medal = (rank) => (rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : rank);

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
      <div class="card kpi"><div class="kpi-label">团队成员</div><div class="num">{{ st.people }}</div><div class="kpi-note">在册成员</div></div>
      <div class="card kpi"><div class="kpi-label">技能条目</div><div class="num">{{ st.skills }}</div><div class="kpi-note">{{ D.categories.length }} 个类别</div></div>
      <div class="card kpi"><div class="kpi-label">已认证技能</div><div class="num">{{ st.verified }}</div><div class="kpi-note">待确认 {{ st.pending }} · 自评 {{ st.self }}</div></div>
      <div class="card kpi"><div class="kpi-label">技能覆盖率</div><div class="num">{{ st.coverage }}%</div><div class="kpi-note">{{ st.covered }}/{{ st.skills }} 项技能有人掌握</div></div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <h3>
        数据源插件
        <span class="hint">已安装 {{ installedPlugins.length }} / {{ (D.plugins || []).length }} · 每项技能 2–3 类独立证据交叉验证即可</span>
      </h3>
      <div v-if="installedPlugins.length" class="src-grid">
        <div v-for="p in installedPlugins" :key="p.id" class="src-item">
          <div class="src-top">
            <b>{{ p.name }}</b>
            <span class="badge ok">已安装</span>
          </div>
          <small>{{ p.description }}</small>
          <small class="src-count">
            配置：<template v-if="(p.config || []).length">{{ configuredCount(p) }}/{{ p.config.length }} 已配</template><template v-else>无需配置</template>
            · {{ KIND_TXT[p.kind] || p.kind }}
          </small>
        </div>
      </div>
      <div v-else class="empty">
        还没有安装数据源插件 ——
        <RouterLink v-if="store.role === 'admin'" to="/system?tab=plugins">去 系统 → 插件 安装</RouterLink>
        <span v-else>等管理员在「系统 → 插件」安装后，这里会显示可用的数据源</span>
      </div>
    </div>

    <div class="card" style="margin-bottom: 14px">
      <h3>数据怎么被用起来 <span class="hint">数据源 → 技能证据 → 应用场景</span></h3>
      <div class="flow">
        <div class="flow-step">
          <b>① 数据源</b>
          <div class="small muted">{{ installedPlugins.map((p) => p.name).join(" / ") || "—（还没安装数据源插件）" }}</div>
        </div>
        <div class="flow-arrow">→</div>
        <div class="flow-step">
          <b>② 技能证据</b>
          <div class="small muted">{{ st.verified }} 已认证 · {{ st.pending }} 待确认 · 覆盖 {{ st.covered }}/{{ st.skills }} 技能</div>
        </div>
        <div class="flow-arrow">→</div>
        <div class="flow-step">
          <b>③ 应用</b>
          <div class="small">
            <RouterLink to="/profile">我的档案</RouterLink> ·
            <RouterLink to="/jobs">职位与技能</RouterLink> ·
            <RouterLink to="/staffing">排兵布阵</RouterLink> ·
            <RouterLink to="/performance">绩效闭环</RouterLink>
          </div>
          <div class="small muted">看清自己 / 岗位标准 / 选人配队 / 绩效证据</div>
        </div>
      </div>
      <p v-if="store.role === 'admin'" class="small" style="margin: 10px 0 0">
        管理员：先去 <RouterLink to="/system?tab=plugins">系统 → 插件</RouterLink> 安装 / 配置数据源插件（工时系统、绩效、Wiki、Git、简历、BOSS、O*NET）。
      </p>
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

    <div class="card mt14">
      <h3>
        冒险者排行榜 <span class="hint">总经验 = 各技能分之和 · 每 100 XP 升 1 级</span>
        <select v-if="(D.orgs || []).length" v-model="leaderOrg" style="margin-left: 8px" @change="loadLeader">
          <option value="">全部组织</option>
          <option v-for="o in D.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
      </h3>
      <div v-if="!leader.length" class="empty">还没有可排名的成员</div>
      <div v-for="x in leader.slice(0, 10)" :key="x.id" class="lb-row">
        <span class="lb-rank">{{ medal(x.rank) }}</span>
        <span class="lb-name">{{ x.name }} <span class="small muted">{{ x.unit }}</span></span>
        <span class="lb-lv">Lv.{{ x.level }} <span class="small muted">{{ x.title }}</span></span>
        <div class="lb-bar"><i :style="{ width: Math.min(100, x.xp % 100 || (x.xp ? 100 : 0)) + '%' }"></i></div>
        <span class="lb-xp">{{ x.xp }} XP</span>
      </div>
    </div>
  </div>
</template>

<style>
.flow { display: flex; align-items: stretch; gap: 10px; flex-wrap: wrap; }
.flow-step { flex: 1; min-width: 200px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
.flow-arrow { display: flex; align-items: center; color: #94a3b8; font-size: 18px; }
</style>

<style>
.lb-row { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; }
.lb-row:last-child { border-bottom: 0; }
.lb-rank { width: 26px; text-align: center; font-size: 15px; }
.lb-name { width: 150px; font-weight: 600; }
.lb-lv { width: 150px; font-size: 13px; color: #4f46e5; font-weight: 600; }
.lb-bar { flex: 1; height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
.lb-bar i { display: block; height: 100%; background: linear-gradient(90deg, #6366f1, #22c55e); border-radius: 999px; }
.lb-xp { width: 70px; text-align: right; font-size: 12px; color: #64748b; }
</style>
