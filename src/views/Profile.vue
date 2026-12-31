<script setup>
import { computed, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { roleName, skillOf, orgOptions, STATUS_TXT, STATUS_CLS } from "../helpers.js";

const store = useAppStore();
const D = computed(() => store.data);
const me = computed(() => (D.value && D.value.me) || null);

const personId = ref("");
watch(
  () => me.value && me.value.personId,
  (id) => {
    if (id && !personId.value) personId.value = id;
  },
  { immediate: true }
);
const skillId = ref(null);

const showInit = ref(false);
const initForm = ref({ name: "", role: "", email: "", gradeP: "", gradeT: "", unit: "", orgId: "", load: 60 });
const hasOrgs = computed(() => (D.value.orgs || []).length > 0);
const orgs = computed(() => orgOptions(D.value.orgs));
const initResume = ref(null);
const resumeInput = ref(null);

function pickResume() {
  if (resumeInput.value) {
    resumeInput.value.value = "";
    resumeInput.value.click();
  }
}

async function onResumeReupload(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) return store.toast("简历文件不能超过 5MB", "error");
  const pid = person.value && person.value.id;
  if (!pid) return;
  const b64 = await fileToBase64(f);
  const out = await store.run(() => api.reanalyzeResume(pid, { filename: f.name, base64: b64 }));
  if (out) {
    const how = out.mode === "llm" ? `AI 分析${out.model ? " · " + out.model : ""}` : "规则分析";
    store.toast(`简历已分析：${out.skills.length} 项技能（${how}）`, "ok");
  }
}
const canManage = computed(() => ["coe", "admin"].includes(store.role));

function openInit() {
  initForm.value = { name: "", role: (D.value.roles[0] || {}).id || "", email: "", gradeP: "", gradeT: "", unit: "", orgId: "", load: 60 };
  initResume.value = null;
  showInit.value = true;
}
function onResumePick(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) {
    initResume.value = null;
    return;
  }
  if (f.size > 5 * 1024 * 1024) {
    store.toast("简历文件不能超过 5MB", "error");
    e.target.value = "";
    initResume.value = null;
    return;
  }
  initResume.value = f;
}
async function fileToBase64(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) bin += String.fromCharCode(...buf.subarray(i, i + chunk));
  return btoa(bin);
}
async function saveInit() {
  const f = initForm.value;
  if (!f.name.trim()) return store.toast("姓名必填", "error");
  if (!f.role) return store.toast("请选择岗位", "error");
  const body = {
    name: f.name.trim(),
    role: f.role,
    email: (f.email || "").trim(),
    gradeP: (f.gradeP || "").trim(),
    gradeT: (f.gradeT || "").trim(),
    ...(f.orgId ? { orgId: f.orgId } : { unit: (f.unit || "").trim() }),
    load: Number(f.load) || 60,
  };
  if (initResume.value) {
    body.resume = { filename: initResume.value.name, base64: await fileToBase64(initResume.value) };
  }
  const out = await store.run(
    () => api.createPerson(body),
    initResume.value ? "已创建用户档案并导入简历技能（待确认）" : "已创建用户档案"
  );
  if (out) {
    showInit.value = false;
    personId.value = out.id;
  }
}

const person = computed(
  () =>
    D.value.people.find((p) => p.id === personId.value) ||
    D.value.people.find((p) => me.value && p.id === me.value.personId) ||
    D.value.people[0] ||
    null
);
const isSelf = computed(() => !!(person.value && me.value && me.value.personId === person.value.id));

const counts = computed(() => {
  let verified = 0, pending = 0, self = 0;
  Object.values((person.value && person.value.skills) || {}).forEach((s) => {
    if (s.status === "verified") verified++;
    else if (s.status === "pending") pending++;
    else self++;
  });
  return { verified, pending, self };
});

// 技能树按类别分组：items = 本人已评估的技能，pending = 该类别下词典里本人尚未评估的技能（灰色占位）
const groups = computed(() =>
  D.value.categories
    .map((c) => {
      const all = D.value.skills.filter((s) => s.cat === c);
      const mine = Object.keys(person.value.skills || {}).filter((sid) => skillOf(D.value, sid).cat === c);
      return { c, items: mine, pending: all.filter((s) => !(person.value.skills || {})[s.id]).map((s) => s.id) };
    })
    .filter((g) => g.items.length || g.pending.length)
);
function pendingTip(sid) {
  store.toast(`「${skillOf(D.value, sid).name}」尚未评估：可由主管 / COE 在该成员档案中补充评估`, "default");
}

// 职级（P/T）→ 期望的技能等级（草案映射，需 COE 确认）
const gradeExpect = computed(() => {
  const tStr = person.value.gradeT;
  if (!tStr) return null;
  const t = Number(String(tStr).replace(/\D/g, ""));
  if (!t) return null;
  if (t <= 3) return 1;
  if (t <= 6) return 2;
  if (t <= 8) return 3;
  if (t <= 10) return 4;
  return 5;
});

const radar = computed(() => {
  const p = person.value;
  const cats = D.value.categories;
  const n = cats.length;
  const cx = 190, cy = 170, R = 114;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * R * r, cy + Math.sin(a) * R * r];
  };
  const cur = cats.map((c) => {
    let m = 0;
    Object.keys(p.skills || {}).forEach((sid) => {
      if (skillOf(D.value, sid).cat === c) m = Math.max(m, p.skills[sid].level);
    });
    return m / 5;
  });
  const req = cats.map((c) => {
    let m = 0;
    (D.value.roleReqs[p.role] || []).forEach(([sid, min]) => {
      if (skillOf(D.value, sid).cat === c) m = Math.max(m, min);
    });
    return m / 5;
  });
  const poly = (arr) => arr.map((v, i) => pt(i, Math.max(v, 0.025)).map((x) => x.toFixed(1)).join(",")).join(" ");
  const ring = (r) => cats.map((_, i) => pt(i, r).map((x) => x.toFixed(1)).join(",")).join(" ");
  return {
    rings: [0.25, 0.5, 0.75, 1].map(ring),
    axes: cats.map((_, i) => { const [x, y] = pt(i, 1); return { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1) }; }),
    curPts: poly(cur),
    reqPts: poly(req),
    dots: cur.map((v, i) => { const [x, y] = pt(i, Math.max(v, 0.025)); return { x: x.toFixed(1), y: y.toFixed(1) }; }),
    labels: cats.map((c, i) => {
      const [x, y] = pt(i, 1.16);
      const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
      return { x: x.toFixed(1), y: y.toFixed(1), anchor, text: c === "产品/项目管理" ? "产品/项目" : c };
    }),
  };
});

const canSwitchPerson = computed(() => store.role !== "employee");

// 每个人填自己的采集配置（工时系统/ wiki 的 MCP 地址 + 其它 token）→ 保存后自动采集
const showCreds = ref(false);
const credsForm = ref({ tengyunMcpUrl: "", wikiMcpUrl: "", jiraMcpUrl: "", gitToken: "", jixiaoToken: "" });
// 插件驱动显示：只显示已安装插件对应的采集字段
const installedPlugins = computed(() => new Set((D.value.plugins || []).filter((p) => p.installed).map((p) => p.id)));
const hasPlugin = (id) => installedPlugins.value.has(id);
const credsCfg = computed(() =>
  [
    { key: "tengyunMcpUrl", plugin: "tengyun", label: "工时 MCP 地址", placeholder: "https://mcp.example.com/tengyun/<你的token>" },
    { key: "wikiMcpUrl", plugin: "wiki", label: "Wiki MCP 地址", placeholder: "https://mcp.example.com/wiki/v1/<你的token>" },
    { key: "jiraMcpUrl", plugin: "jira", label: "Jira MCP 地址（可选）", placeholder: "https://mcp.example.com/jira/v2/<你的token>" },
    { key: "gitToken", plugin: "git", label: "Git Token", placeholder: "GitLab Personal Access Token" },
    { key: "jixiaoToken", plugin: "jixiao", label: "绩效系统 Token（authorization）", placeholder: "jixiao authorization 头" },
  ].filter((c) => !c.plugin || hasPlugin(c.plugin))
);
function openCreds() {
  const c = (person.value && person.value.creds) || {};
  credsForm.value = {
    tengyunMcpUrl: c.tengyunMcpUrl || "",
    wikiMcpUrl: c.wikiMcpUrl || "",
    jiraMcpUrl: c.jiraMcpUrl || "",
    gitToken: c.gitToken || "",
    jixiaoToken: c.jixiaoToken || "",
  };
  showCreds.value = true;
}
async function saveCreds() {
  store.busy = true;
  try {
    const out = await api.saveCreds(credsForm.value);
    const c = out.collect || {};
    const parts = [];
    for (const [k, label] of [["tengyun", "工时系统"], ["wiki", "Wiki"], ["gitlab", "GitLab"], ["jira", "Jira"], ["jixiao", "绩效系统"]]) {
      if (!c[k]) continue;
      if (c[k].error) parts.push(`${label} 采集失败：${c[k].error}`);
      else if (k === "tengyun") parts.push(`工时系统 ${c[k].worklogs} 条工时 / ${c[k].projects} 个项目（命中 ${c[k].matched} 技能）`);
      else if (k === "wiki") parts.push(`Wiki ${c[k].pages} 篇（命中 ${c[k].matched} 技能）`);
      else if (k === "gitlab") parts.push(`GitLab ${c[k].pushes} 次推送 / ${c[k].projects} 个项目（命中 ${c[k].matched} 技能）`);
      else if (k === "jira") parts.push(`Jira ${c[k].total} 个 issue（命中 ${c[k].matched} 技能）`);
      else if (k === "jixiao") parts.push(`绩效 ${c[k].periodName || c[k].period || ""}：${c[k].indicators} 条指标（命中 ${c[k].matched} 技能）`);
    }
    const failed = parts.some((x) => x.includes("失败"));
    store.toast("采集配置已保存" + (parts.length ? "；" + parts.join(" · ") : ""), failed ? "error" : "ok");
    await store.load();
    showCreds.value = false;
  } catch (e) {
    store.toast(e.message || "保存失败", "error");
  } finally {
    store.busy = false;
  }
}

const evidence = computed(() => {
  const p = person.value;
  const keys = Object.keys(p.skills || {});
  if (!keys.length) return null;
  const sid = skillId.value && p.skills[skillId.value] ? skillId.value : keys[0];
  const s = p.skills[sid];
  const sk = skillOf(D.value, sid);
  return { sid, s, sk, evs: s.ev || [] };
});

function switchPerson(e) {
  personId.value = e.target.value;
  skillId.value = null;
}

// 游戏化评分：本人自评（0–10）+ 领导评（0–10）
const hl = computed(() => {
  const h = (person.value && person.value.resume && person.value.resume.highlights) || {};
  return {
    positions: h.positions || [],
    projects: h.projects || [],
    awards: h.awards || [],
    certs: h.certs || [],
    patents: h.patents || [],
  };
});

// 职业兴趣结果（我的档案 → 职业兴趣 保存的 interestResult）→ 兴趣代码 + 匹配方向
const interestBrief = computed(() => {
  const r = D.value.interestResult;
  if (!r || !r.scores) return null;
  const roles = D.value.roles || [];
  const hints = Object.entries((D.value.interest && D.value.interest.roleHints) || {})
    .filter(([rid]) => !roles.length || roles.some((x) => x.id === rid))
    .map(([rid, dd]) => ({
      rid,
      name: (roles.find((x) => x.id === rid) || {}).name || rid,
      score: Math.round(dd.reduce((s, x) => s + (r.scores[x] || 0), 0) / dd.length),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return { code: r.code, at: r.at, hints };
});

// 技能证据确认：本人确认（pending → self）；主管 / COE 审核通过（→ verified）；驳回移除
async function confirmSkill() {
  if (!evidence.value) return;
  const out = await store.run(() => api.confirmSkill(person.value.id, evidence.value.sid));
  if (out) {
    store.toast(out.status === "verified" ? "已审核通过（已认证）" : "已确认（自评）", "ok");
    loadGame();
    loadGrowth();
  }
}
async function rejectSkill() {
  if (!evidence.value) return;
  if (!confirm(`驳回并移除技能「${evidence.value.sk.name}」？`)) return;
  const sid = evidence.value.sid;
  const out = await store.run(() => api.rejectSkill(person.value.id, sid), "已驳回并移除");
  if (out) {
    skillId.value = null;
    loadGame();
  }
}

const canLeader = computed(() => ["manager", "hrbp", "coe", "admin"].includes(store.role));

// 成长目标（天赋树）：员工自己点「想升级到 Lx」，领导也可以给成员点
const aspiration = computed(() => {
  const a = (person.value && person.value.aspirations) || {};
  return evidence.value ? a[evidence.value.sid] || null : null;
});
async function setAspiration(targetLevel) {
  if (!evidence.value) return;
  const out = await store.run(
    () => api.saveAspiration(person.value.id, evidence.value.sid, { targetLevel }),
    targetLevel ? `已设定成长目标：${evidence.value.sk.name} → L${targetLevel}` : "已取消成长目标"
  );
  if (out) loadGame();
}

// 自评 / 领导评输入：非 0–10 的数字 → 页面报错并恢复原值（不静默忽略）
async function onRate(field, e) {
  const raw = e.target.value;
  const n = Number(raw);
  if (raw === "" || !Number.isFinite(n) || n < 0 || n > 10) {
    store.toast(`${field === "leader" ? "领导评" : "自评"}只能是 0–10 的数字（当前输入：${raw === "" ? "空" : raw}）`, "error");
    e.target.value = ((evidence.value && evidence.value.s[field]) || 0);
    return;
  }
  await rateSkill({ [field]: n });
}

async function rateSkill(body) {
  if (!evidence.value) return;
  const pid = person.value.id;
  const sid = evidence.value.sid;
  const out = await store.run(() => api.rateSkill(pid, sid, body));
  if (out) {
    store.toast(`技能分 ${out.score} · L${out.level}（自评 ${out.self} + 领导评 ${out.leader}）`, "ok");
    loadGrowth();
    loadGame();
  }
}

// 成长历程（当前选中技能的分数变化）
const growth = ref(null);
async function loadGrowth() {
  const p = person.value;
  if (!p || !p.id) return;
  try {
    growth.value = await api.growth(p.id);
  } catch {
    growth.value = null;
  }
}
const game = ref(null);
async function loadGame() {
  const p = person.value;
  if (!p || !p.id) return;
  try {
    game.value = await api.game(p.id);
  } catch {
    game.value = null;
  }
}
watch(
  () => person.value && person.value.id,
  () => {
    loadGrowth();
    loadGame();
  },
  { immediate: true }
);
const growthSeries = computed(() => {
  const sid = evidence.value && evidence.value.sid;
  if (!sid || !growth.value) return [];
  return (growth.value.history || []).filter((h) => h.skillId === sid);
});
const spark = computed(() => {
  const pts = growthSeries.value;
  if (pts.length < 2) return "";
  const W = 320, H = 60, P = 4;
  return pts.map((p, i) => `${((W * i) / (pts.length - 1)).toFixed(1)},${(H - (Math.min(100, p.score) / 100) * (H - 2 * P) - P).toFixed(1)}`).join(" ");
});
</script>

<template>
  <div v-if="person">
    <div class="page-head">
      <div><h1>我的技能档案</h1></div>
      <div class="inline-actions">
        <label v-if="canSwitchPerson" class="small muted">
          切换人物：
          <select :value="person.id" @change="switchPerson">
            <option v-for="x in D.people" :key="x.id" :value="x.id">{{ x.name }} · {{ roleName(D, x.role) }}</option>
          </select>
        </label>
        <button v-if="isSelf" class="btn ghost small" @click="openCreds">采集配置</button>
        <button v-if="isSelf || canManage" class="btn ghost small" :disabled="store.busy" @click="pickResume">
          上传 / 重新分析简历
        </button>
        <input ref="resumeInput" type="file" accept=".pdf,.docx,.txt,.md" style="display: none" @change="onResumeReupload" />
        <button v-if="canManage" class="btn primary small" @click="openInit">+ 初始化用户</button>
      </div>
    </div>

    <div class="card profile-hero">
      <div class="avatar big">{{ person.name[0] }}</div>
      <div class="ph-main">
        <div class="ph-name">
          {{ person.name }}
          <span v-if="isSelf" class="badge ok">本人</span>
        </div>
        <div class="ph-sub">{{ person.title || roleName(D, person.role) }} · {{ roleName(D, person.role) }} · {{ D.meta.unitShort }}</div>
        <div class="ph-chips">
          <span class="chip">上级：{{ D.perf.superior }}</span>
          <span v-if="person.gradeT" class="chip" :title="D.meta.gradeNote || ''">
            职级 {{ person.gradeP }} / {{ person.gradeT }} · 期望 L{{ gradeExpect }}
          </span>
          <span v-if="interestBrief" class="chip" title="O*NET RIASEC 职业兴趣（我的档案 → 职业兴趣）">
            🎯 兴趣 {{ interestBrief.code }} · 匹配方向 {{ interestBrief.hints.map((h) => h.name).join(" / ") }}
          </span>
          <span class="chip">当前负荷 {{ person.load }}%</span>
          <span class="chip">已认证 {{ counts.verified }}</span>
          <span class="chip">待确认 {{ counts.pending }}</span>
          <span class="chip">自评 {{ counts.self }}</span>
        </div>
      </div>
    </div>

    <div v-if="game" class="card mt14 game-hero">
      <div class="player-row">
        <div class="player-avatar">{{ (person.name || "?")[0] }}</div>
        <div class="player-main">
          <div class="player-name">
            {{ person.name }}
            <span class="lv-badge">Lv.{{ game.player.level }}</span>
            <span class="player-title">{{ game.player.title }}</span>
          </div>
          <div class="xpbar big"><i :style="{ width: game.player.progress + '%' }"></i></div>
          <div class="small muted">
            总经验 {{ game.player.xp }} XP · 距下一级还差 {{ Math.max(0, Math.round(game.player.nextXp - game.player.xp)) }} XP
          </div>
        </div>
        <div class="game-stats">
          <b>{{ game.achievements.unlocked }}/{{ game.achievements.total }}</b>
          <span>成就</span>
        </div>
      </div>
    </div>

    <div v-if="game" class="grid-2 mt14">
      <div class="card">
        <h3>成就徽章 <span class="hint">已解锁 {{ game.achievements.unlocked }} / {{ game.achievements.total }}</span></h3>
        <div class="ach-grid">
          <div v-for="a in game.achievements.list" :key="a.id" class="ach" :class="{ on: a.unlocked }" :title="a.desc">
            <span class="ach-icon">{{ a.icon }}</span>
            <span class="ach-name">{{ a.name }}</span>
            <span class="ach-desc small muted">{{ a.desc }}</span>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>任务</h3>
        <div v-for="q in game.quests" :key="q.id" class="quest" :class="{ done: q.done }">
          <span class="qico">{{ q.done ? "✅" : "🎯" }}</span>
          <div class="qmain">
            <div class="qname">{{ q.name }} <span class="small muted">{{ q.current }}/{{ q.target }}</span></div>
            <div class="qdesc small muted">{{ q.desc }}</div>
            <div class="xpbar"><i :style="{ width: Math.round((q.current / q.target) * 100) + '%' }"></i></div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="person.tengyun || person.wiki || person.gitlab || person.jira || person.jixiao || person.resume"
      class="card mt14"
    >
      <h3>采集到的数据</h3>
      <p v-if="person.collect && person.collect.summary" class="small" style="margin: 0 0 8px">{{ person.collect.summary }}</p>
      <div class="grid-2 even">
        <div v-if="person.tengyun" class="kv-row">
          <span class="k"><b>工时系统</b> <span class="small muted">工时 / 任务 / 项目</span></span>
          <span class="v small">{{ person.tengyun.worklogs }} 条工时 · {{ person.tengyun.hours }}h · {{ person.tengyun.tasks }} 任务</span>
        </div>
        <div v-if="person.wiki" class="kv-row">
          <span class="k"><b>Wiki</b> <span class="small muted">文章</span></span>
          <span class="v small">{{ person.wiki.pages }} 篇<span v-if="(person.wiki.top || []).length"> · 最近：{{ person.wiki.top.slice(0, 2).join(" / ") }}</span></span>
        </div>
        <div v-if="person.gitlab" class="kv-row">
          <span class="k"><b>GitLab</b> <span class="small muted">{{ person.gitlab.user }}</span></span>
          <span class="v small">{{ person.gitlab.pushes }} 次推送 · {{ (person.gitlab.projects || []).slice(0, 3).map((x) => x.name).join("、") || "无" }}</span>
        </div>
        <div v-if="person.jira" class="kv-row">
          <span class="k"><b>Jira</b> <span class="small muted">指派给我的 issue</span></span>
          <span class="v small">{{ person.jira.total }} 个<span v-if="(person.jira.top || []).length"> · {{ person.jira.top.slice(0, 2).map((x) => x.key).join("、") }}</span></span>
        </div>
        <div v-if="person.jixiao" class="kv-row">
          <span class="k"><b>绩效</b> <span class="small muted">{{ person.jixiao.periodName || person.jixiao.period }}</span></span>
          <span class="v small">{{ (person.jixiao.indicators || []).length }} 条指标<span v-if="person.jixiao.unit"> · {{ person.jixiao.unit }}</span><span v-if="person.jixiao.superior"> · 上级：{{ person.jixiao.superior }}</span></span>
        </div>
        <div v-if="person.resume" class="kv-row">
          <span class="k"><b>简历</b> <span class="small muted">{{ person.resume.file }}</span></span>
          <span class="v small">
            {{ person.resume.chars }} 字 · {{ person.resume.mode === "llm" ? "AI 分析" + (person.resume.model ? " · " + person.resume.model : "") : "规则分析" }}
            <span v-if="(person.resume.keywords || []).length"> · 技能：{{ person.resume.keywords.slice(0, 4).join("、") }}</span>
          </span>
        </div>
      </div>
    </div>

    <div v-if="person.resume && (person.resume.summary || hl.positions.length || hl.projects.length || hl.awards.length || hl.certs.length || hl.patents.length)" class="card mt14">
      <h3>
        简历画像
        <span class="hint">{{ person.resume.file }} · {{ person.resume.mode === "llm" ? "AI 分析" : "规则分析" }}</span>
      </h3>
      <p v-if="person.resume.summary" class="small" style="margin: 0 0 8px">{{ person.resume.summary }}</p>
      <div v-if="hl.positions.length" class="kv-row"><span class="k">职位</span><span class="v small">{{ hl.positions.join("；") }}</span></div>
      <div v-if="hl.projects.length" class="kv-row"><span class="k">项目</span><span class="v small">{{ hl.projects.join("；") }}</span></div>
      <div v-if="hl.awards.length" class="kv-row"><span class="k">获奖</span><span class="v small">{{ hl.awards.join("；") }}</span></div>
      <div v-if="hl.certs.length" class="kv-row"><span class="k">证书</span><span class="v small">{{ hl.certs.join("；") }}</span></div>
      <div v-if="hl.patents.length" class="kv-row"><span class="k">专利</span><span class="v small">{{ hl.patents.join("；") }}</span></div>
    </div>

    <div class="grid-2 mt14">
      <div class="card">
        <h3>能力雷达 <span class="hint">当前 vs 岗位要求</span></h3>
        <svg viewBox="0 0 380 330" class="radar-svg">
          <polygon v-for="(r, i) in radar.rings" :key="'r' + i" :points="r" fill="none" stroke="#e2e8f0" stroke-width="1" />
          <line v-for="(a, i) in radar.axes" :key="'a' + i" :x1="a.x1" :y1="a.y1" :x2="a.x2" :y2="a.y2" stroke="#e2e8f0" />
          <polygon :points="radar.reqPts" fill="rgba(245,158,11,.08)" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3" />
          <polygon :points="radar.curPts" fill="rgba(79,70,229,.18)" stroke="#4f46e5" stroke-width="2" />
          <circle v-for="(d, i) in radar.dots" :key="'d' + i" :cx="d.x" :cy="d.y" r="2.8" fill="#4f46e5" />
          <text v-for="(l, i) in radar.labels" :key="'l' + i" :x="l.x" :y="l.y" :text-anchor="l.anchor" font-size="10.5" fill="#64748b">{{ l.text }}</text>
        </svg>
        <div class="legend-row">
          <span><i class="lg" style="background: #4f46e5"></i>当前</span>
          <span><i class="lg dashed"></i>岗位要求</span>
        </div>
      </div>

      <div class="card">
        <h3>技能树 <span class="hint">🎯 = 想升级的成长目标</span></h3>
        <div class="skill-tree">
          <div v-for="g in groups" :key="g.c" class="tg">
            <div class="tg-title">
              <span>{{ g.c }}</span>
              <span>{{ g.items.length }}<template v-if="g.pending.length"> · 未评估 {{ g.pending.length }}</template></span>
            </div>
            <div class="sk-nodes">
              <div
                v-for="sid in g.items"
                :key="sid"
                class="sk-node"
                :class="['lv' + (person.skills[sid].level || 0), { active: evidence && evidence.sid === sid }]"
                @click="skillId = sid"
              >
                <div
                  class="sk-ring"
                  :style="{ background: `conic-gradient(#4f46e5 ${Math.round(person.skills[sid].score || 0) * 3.6}deg, #e2e8f0 0deg)` }"
                >
                  <span>L{{ person.skills[sid].level || 0 }}</span>
                </div>
                <div class="sk-body">
                  <div class="sk-name">
                    {{ skillOf(D, sid).name }}
                    <span v-if="person.aspirations && person.aspirations[sid]" class="sk-aim" :title="`成长目标 L${person.aspirations[sid].targetLevel}（${person.aspirations[sid].by === 'self' ? '本人自选' : '领导推荐'}）`">🎯 L{{ person.aspirations[sid].targetLevel }}</span>
                  </div>
                  <div class="sk-score small muted">{{ Math.round(person.skills[sid].score || 0) }} 分</div>
                  <div class="xpbar"><i :style="{ width: Math.min(100, person.skills[sid].score || 0) + '%' }"></i></div>
                </div>
              </div>
              <div
                v-for="sid in g.pending"
                :key="sid"
                class="sk-node pending"
                title="尚未评估：可由主管 / COE 在档案中补充评估"
                @click="pendingTip(sid)"
              >
                <div class="sk-ring"><span>—</span></div>
                <div class="sk-body">
                  <div class="sk-name">{{ skillOf(D, sid).name }}</div>
                  <div class="sk-score small muted">未评估</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="card mt14" v-if="evidence">
      <h3>
        证据链 · {{ evidence.sk.name }}
        <span class="badge" :class="STATUS_CLS[evidence.s.status]">{{ STATUS_TXT[evidence.s.status] }}</span>
        <span class="hint">{{ evidence.sk.cat }} · L{{ evidence.s.level }} · {{ evidence.s.score || 0 }} 分 · 来源：{{ (evidence.sk.src || []).join(" / ") }}</span>
      </h3>
      <div class="rating-row" style="display: flex; gap: 14px; align-items: center; margin: 8px 0; flex-wrap: wrap">
        <span class="small muted">
          技能分 {{ evidence.s.score || 0 }} / 100 = 过程 {{ evidence.s.process || 0 }} + 自评 {{ evidence.s.self || 0 }} + 领导评 {{ evidence.s.leader || 0 }}
        </span>
        <label v-if="isSelf" class="small">
          自评（0–10）
          <input type="number" min="0" max="10" step="1" :value="evidence.s.self || 0" style="width: 64px" @change="(e) => onRate('self', e)" />
        </label>
        <label v-if="canLeader" class="small">
          领导评（0–10）
          <input type="number" min="0" max="10" step="1" :value="evidence.s.leader || 0" style="width: 64px" @change="(e) => onRate('leader', e)" />
        </label>
      </div>
      <div v-if="isSelf || canLeader" style="display: flex; gap: 10px; align-items: center; margin: 0 0 8px; flex-wrap: wrap">
        <span class="small muted">成长目标（想升级到）</span>
        <select :value="aspiration ? aspiration.targetLevel : 0" @change="(e) => setAspiration(Number(e.target.value))">
          <option :value="0">不设定</option>
          <option v-for="l in 5" :key="l" :value="l" :disabled="l <= (evidence.s.level || 0)">L{{ l }}</option>
        </select>
        <span v-if="aspiration" class="small">
          🎯 L{{ aspiration.targetLevel }}
          <span class="muted">（{{ aspiration.by === "self" ? "本人自选" : "领导推荐" }} · {{ aspiration.at }}）</span>
        </span>
      </div>
      <div v-if="isSelf || canLeader" style="display: flex; gap: 8px; align-items: center; margin: 6px 0; flex-wrap: wrap">
        <span class="small muted">证据状态：{{ STATUS_TXT[evidence.s.status] }}</span>
        <button v-if="isSelf && evidence.s.status === 'pending'" class="btn primary small" @click="confirmSkill">✅ 确认这项技能（自评）</button>
        <button v-if="canLeader && evidence.s.status !== 'verified'" class="btn primary small" @click="confirmSkill">✅ 审核通过（已认证）</button>
        <button v-if="evidence.s.status !== 'verified'" class="btn ghost small" @click="rejectSkill">驳回 / 移除</button>
      </div>

      <div class="evidence-list">
        <div v-for="(e, i) in evidence.evs" :key="i" class="ev-item">
          <span class="ev-type">{{ e.t }}</span>
          <div class="ev-body">{{ e.text }}<span class="ev-date">{{ e.d || "" }}</span></div>
        </div>
        <p v-if="!evidence.evs.length" class="small muted">🔒 无证据可见（仅本人 / HR / 管理员可查看证据原文）</p>
      </div>
    </div>

    <div class="card mt14" v-if="evidence && growth">
      <h3>成长历程 · {{ evidence.sk.name }} <span class="hint">{{ growthSeries.length }} 个分数变化点</span></h3>
      <svg v-if="growthSeries.length > 1" viewBox="0 0 320 60" style="width: 100%; max-width: 420px; height: 64px">
        <polyline :points="spark" fill="none" stroke="#4f46e5" stroke-width="2" />
      </svg>
      <div v-else class="small muted">还没有分数变化历史（自评 / 领导评 / 采集 / 项目结项后会记录）</div>
      <div v-for="(h, i) in growthSeries.slice().reverse().slice(0, 8)" :key="i" class="kv-row">
        <span class="k small">{{ String(h.at).slice(0, 16).replace("T", " ") }}</span>
        <span class="v small">{{ h.score }} 分（L{{ h.level }}） · {{ h.source }}{{ h.reason ? " · " + h.reason : "" }}</span>
      </div>
    </div>

  </div>
  <div v-else class="card">
    <h3>还没有成员档案</h3>
    <p class="small muted">点下方按钮初始化第一个成员。</p>
    <button v-if="canManage" class="btn primary small" @click="openInit">+ 初始化用户</button>
  </div>
    <div v-if="showInit" class="modal-mask" @click.self="showInit = false">
      <div class="modal">
        <h3>初始化用户</h3>
        <div class="form-row"><label>姓名 *</label><input v-model="initForm.name" placeholder="例如：张三" /></div>
        <div class="form-row">
          <label>岗位 *</label>
          <select v-if="(D.roles || []).length" v-model="initForm.role">
            <option value="" disabled>请选择</option>
            <option v-for="r in D.roles" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>
          <input v-else v-model="initForm.role" placeholder="例如：后端开发（岗位词典待导入，先手填）" />
        </div>
        <div class="form-grid">
          <div class="form-row"><label>职级 P</label><input v-model="initForm.gradeP" placeholder="P3" /></div>
          <div class="form-row"><label>职级 T</label><input v-model="initForm.gradeT" placeholder="T7" /></div>
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>团队 / 部门</label>
            <select v-if="hasOrgs" v-model="initForm.orgId">
              <option value="" disabled>请选择</option>
              <option v-for="o in orgs" :key="o.id" :value="o.id">{{ o.label }}</option>
            </select>
            <input v-else v-model="initForm.unit" />
          </div>
          <div class="form-row"><label>当前负荷 %</label><input v-model.number="initForm.load" type="number" min="0" max="100" /></div>
        </div>
        <div class="form-row"><label>邮箱</label><input v-model="initForm.email" /></div>
        <div class="form-row">
          <label>简历（可选）</label>
          <input type="file" accept=".pdf,.docx,.txt,.md" @change="onResumePick" />
          <span class="small muted">支持 PDF / DOCX / TXT / MD，≤ 5MB</span>
        </div>
        <div class="modal-actions">
          <button class="btn" @click="showInit = false">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="saveInit">创建</button>
        </div>
      </div>
    </div>

    <div v-if="showCreds" class="modal-mask" @click.self="showCreds = false">
      <div class="modal" style="width: 520px">
        <h3>我的采集配置</h3>
        <div v-for="c in credsCfg" :key="c.key" class="form-row">
          <label>{{ c.label }}</label>
          <input v-model="credsForm[c.key]" type="password" :placeholder="c.placeholder" />
        </div>
        <div class="modal-actions">
          <button class="btn" @click="showCreds = false">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="saveCreds">保存</button>
        </div>
      </div>
    </div>
</template>


<style>
.game-hero .player-row { display: flex; align-items: center; gap: 14px; }
.game-hero .player-avatar {
  width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; font-size: 24px; font-weight: 700;
  box-shadow: 0 0 0 4px rgba(99, 102, 241, .15);
}
.game-hero .player-main { flex: 1; }
.game-hero .player-name { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 16px; }
.game-hero .lv-badge {
  background: linear-gradient(135deg, #f59e0b, #ef4444); color: #fff; border-radius: 999px;
  padding: 2px 10px; font-size: 13px; font-weight: 700; box-shadow: 0 2px 8px rgba(245, 158, 11, .35);
}
.game-hero .player-title { font-size: 13px; color: #6366f1; font-weight: 600; }
.game-hero .game-stats { text-align: center; }
.game-hero .game-stats b { display: block; font-size: 20px; color: #4f46e5; }
.game-hero .game-stats span { font-size: 12px; color: #64748b; }

.xpbar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 4px; }
.xpbar.big { height: 14px; margin: 8px 0 4px; }
.xpbar i {
  display: block; height: 100%; border-radius: 999px;
  background: linear-gradient(90deg, #6366f1, #22c55e);
  transition: width .6s ease;
}

.ach-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.ach {
  display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px;
  border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc;
  filter: grayscale(1); opacity: .5; text-align: center;
}
.ach.on { filter: none; opacity: 1; background: #eef2ff; border-color: #c7d2fe; box-shadow: 0 2px 8px rgba(99, 102, 241, .12); }
.ach-icon { font-size: 24px; }
.ach-name { font-size: 12.5px; font-weight: 600; }
.ach-desc { font-size: 11px; line-height: 1.3; }

.quest { display: flex; gap: 8px; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; }
.quest:last-child { border-bottom: 0; }
.quest .qico { font-size: 18px; }
.quest .qmain { flex: 1; }
.quest .qname { font-weight: 600; font-size: 13px; }
.quest.done .qname { color: #16a34a; }

.sk-nodes { display: flex; flex-wrap: wrap; gap: 8px; padding: 6px 0 8px; }
.sk-node {
  display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 10px;
  border: 1px solid #e2e8f0; cursor: pointer; background: #fff; transition: box-shadow .2s;
}
.sk-node:hover { box-shadow: 0 2px 10px rgba(79, 70, 229, .18); }
.sk-node.active { border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79, 70, 229, .18); }
.sk-node.lv4 { border-color: #c4b5fd; background: #f5f3ff; }
.sk-node.lv5 { border-color: #fcd34d; background: #fffbeb; box-shadow: 0 0 10px rgba(245, 158, 11, .3); }
.sk-ring {
  width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  flex: 0 0 40px;
}
.sk-ring span {
  width: 30px; height: 30px; border-radius: 50%; background: #fff; display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; color: #4f46e5;
}
.sk-body { min-width: 110px; }
.sk-node .sk-name { font-size: 13px; font-weight: 600; }
.sk-aim { margin-left: 4px; font-size: 11px; color: #b45309; background: #fef3c7; border-radius: 999px; padding: 0 5px; font-weight: 600; }
.sk-node .xpbar { height: 5px; }
.sk-node.pending { border-style: dashed; background: #f8fafc; color: var(--muted); cursor: default; }
.sk-node.pending:hover { box-shadow: none; }
.sk-node.pending .sk-ring { background: #e2e8f0; }
.sk-node.pending .sk-ring span { color: var(--muted); }
.sk-node.pending .sk-name { font-weight: 500; }
</style>
