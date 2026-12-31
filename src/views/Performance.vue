<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const perf = computed(() => D.value.perf);
const worklogName = computed(() => ((D.value.meta.evidenceSources || []).find((s) => s.id === "tengyun") || {}).name || "工时");

// 默认看「目标制定」（绩效系统采到的考核期指标）；过程管理/复盘靠人工记录，没记录时会是空的
const tab = ref("goal");
const retroNote = ref("");
const newCheckin = ref({ date: new Date().toISOString().slice(0, 10), stage: "过程管理", text: "" });

// 进入页面重新拉一次 bootstrap：SPA 的 store.data 只在首次加载时拉，绩效刚采集完时不刷新还是旧数据
onMounted(() => {
  if (store.token) store.load();
});

watch(
  () => D.value.perf.retroNote,
  (v) => {
    retroNote.value = v || "";
  },
  { immediate: true }
);

const doneCheckins = computed(() => perf.value.checkins.filter((c) => c.state === "done").length);
const pendingSug = computed(() => perf.value.skillSuggestions.filter((s) => s.status === "pending"));
const confirmedSug = computed(() => perf.value.skillSuggestions.filter((s) => s.status === "confirmed").length);

const stageCls = (st) => (st === "done" ? "ok" : st === "doing" ? "warn" : "muted");
const stageTxt = (st) => (st === "done" ? "已完成" : st === "doing" ? "进行中" : "未开始");

// 考核阶段：自评 / 上级评 / 360 环评的状态与评分（来自 perf.review）
const review = computed(() => perf.value.review || null);
const rvState = (s) => (s === "done" ? "ok" : s === "doing" ? "warn" : "muted");
const rvTxt = (s) => (s === "done" ? "已完成" : s === "doing" ? "进行中" : "未开始");

// 反馈与改进：领导（或 HR）写反馈，员工看到给自己的反馈；可指向技能与目标等级，对齐天赋树
const canFeedback = computed(() => ["manager", "hrbp", "coe", "admin"].includes(store.role));
const fbForm = ref({ to: "", text: "", skill: "", targetLevel: 0 });
const feedbacks = computed(() => perf.value.feedback || []);
const fbSkillName = (sid) => ((D.value.skills || []).find((s) => s.id === sid) || {}).name || sid;
const fbTargetAspir = computed(() => {
  const p = (D.value.people || []).find((x) => x.id === fbForm.value.to);
  if (!p || !p.aspirations) return [];
  return Object.entries(p.aspirations).map(([sid, a]) => ({ sid, name: fbSkillName(sid), ...a }));
});
async function addFeedback() {
  const f = fbForm.value;
  if (!f.to) return store.toast("请选择成员", "error");
  if (!f.text.trim()) return store.toast("请填写反馈内容", "error");
  const body = { to: f.to, text: f.text.trim() };
  if (f.skill) body.skill = f.skill;
  if (f.targetLevel) body.targetLevel = Number(f.targetLevel);
  const out = await store.run(() => api.addPerfFeedback(body), "反馈已提交");
  if (out) fbForm.value = { to: "", text: "", skill: "", targetLevel: 0 };
}

async function confirmSug(id) {
  await store.run(() => api.confirmSuggestion(id), "已确认");
}
async function rejectSug(id) {
  await store.run(() => api.rejectSuggestion(id), "已驳回");
}
async function addCheckin() {
  const c = newCheckin.value;
  if (!c.text.trim()) return store.toast("请填写过程记录内容", "error");
  const out = await store.run(() => api.addCheckin({ date: c.date, stage: c.stage, text: c.text.trim() }), "已添加过程记录");
  if (out) newCheckin.value = { date: new Date().toISOString().slice(0, 10), stage: "过程管理", text: "" };
}
async function saveRetro() {
  await store.run(() => api.saveRetro(retroNote.value), "复盘记录已保存");
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>绩效闭环</h1>
        <p class="sub">{{ perf.period }} · 当前：{{ perf.status }} · 直接上级：{{ perf.superior }}</p>
      </div>
    </div>

    <div class="loop-cards">
      <div v-for="s in perf.stages" :key="s.k" class="loop-card" :class="[{ active: tab === s.k }, s.status]" @click="tab = s.k">
        <div class="lc-top">
          <span class="lc-dot"></span>
          <b>{{ s.name }}</b>
          <span class="badge" :class="stageCls(s.status)">{{ stageTxt(s.status) }}</span>
        </div>
        <p>{{ s.desc }}</p>
      </div>
    </div>

    <div class="card mt14">
      <!-- 目标制定 -->
      <template v-if="tab === 'goal'">
        <div class="indcol">
          <div>
            <h3>上级指标 <span class="hint">{{ perf.superiorIndicators.length }} 条</span></h3>
            <div v-for="(x, i) in perf.superiorIndicators" :key="i" class="ind">
              <div class="ind-head"><b>{{ x.title.trim() }}</b><span class="weight">{{ x.weight }}%</span></div>
              <pre class="ind-content">{{ x.content }}</pre>
              <div class="wbar"><i :style="{ width: x.weight + '%' }"></i></div>
            </div>
          </div>
          <div>
            <h3>我的指标 <span class="hint">{{ perf.myIndicators.length }} 条</span></h3>
            <div v-for="(x, i) in perf.myIndicators" :key="i" class="ind">
              <div class="ind-head"><b>{{ x.title.trim() }}</b><span class="weight">{{ x.weight }}%</span></div>
              <pre class="ind-content">{{ x.content }}</pre>
              <div class="wbar"><i :style="{ width: x.weight + '%' }"></i></div>
            </div>
          </div>
        </div>
      </template>

      <!-- 过程管理 -->
      <template v-else-if="tab === 'process'">
        <div class="kpis" style="grid-template-columns: repeat(4, 1fr); margin-bottom: 14px">
          <div class="card kpi" style="box-shadow: none"><div class="kpi-label">过程记录</div><div class="num">{{ doneCheckins }}/{{ perf.checkins.length }}</div><div class="kpi-note">check-in 节点</div></div>
          <div class="card kpi" style="box-shadow: none"><div class="kpi-label">累计工时</div><div class="num">{{ perf.totalHours ? perf.totalHours + "h" : "—" }}</div><div class="kpi-note">{{ perf.totalHours ? perf.hoursRange || "" : worklogName + " · 未采集" }}</div></div>
          <div class="card kpi" style="box-shadow: none"><div class="kpi-label">自动沉淀证据</div><div class="num">{{ perf.workEvidence.length }}</div><div class="kpi-note">{{ worklogName }} · 工时 / 任务</div></div>
          <div class="card kpi" style="box-shadow: none"><div class="kpi-label">待确认技能证据</div><div class="num">{{ pendingSug.length }}</div><div class="kpi-note">AI 抽取</div></div>
        </div>

        <div class="grid-2 even">
          <div>
            <h3>过程管理时间线</h3>
            <div class="timeline">
              <div v-for="(c, i) in perf.checkins" :key="i" class="tl-item" :class="c.state">
                <div class="tl-date">{{ c.date }} · {{ c.stage }}</div>
                <div class="tl-text">{{ c.text }}</div>
              </div>
            </div>
            <div class="need-input" style="margin-top: 10px; flex-wrap: wrap">
              <input v-model="newCheckin.date" type="date" />
              <select v-model="newCheckin.stage">
                <option>过程管理</option>
                <option>目标制定</option>
                <option>考核</option>
                <option>复盘</option>
              </select>
              <input v-model="newCheckin.text" placeholder="新增过程记录…" style="flex: 1; min-width: 160px" />
              <button class="btn primary small" @click="addCheckin">添加</button>
            </div>
          </div>
          <div>
            <h3>从{{ worklogName }}自动沉淀的证据 <span class="hint">节选</span></h3>
            <div class="ev-rows">
              <div v-for="(e, i) in perf.workEvidence" :key="i" class="ev-row">
                <span class="ev-date">{{ e.d }}</span>
                <span class="ev-tag">{{ e.tag }}</span>
                <span>{{ e.text }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="mt14">
          <h3>AI 抽取的技能证据（待确认）</h3>
          <div v-for="x in perf.skillSuggestions" :key="x.id" class="sugg-row">
            <span class="badge" :class="x.status === 'confirmed' ? 'ok' : x.status === 'rejected' ? 'muted' : 'warn'">
              {{ x.status === "confirmed" ? "已确认" : x.status === "rejected" ? "已驳回" : "待确认" }}
            </span>
            <span class="s-text">{{ x.from }} → <b>{{ x.to }}</b></span>
            <span class="conf">置信度 {{ Math.round(x.conf * 100) }}%</span>
            <template v-if="x.status === 'pending'">
              <button class="btn primary small" @click="confirmSug(x.id)">确认</button>
              <button class="btn ghost small" @click="rejectSug(x.id)">驳回</button>
            </template>
          </div>
        </div>
      </template>

      <!-- 考核 -->
      <template v-else-if="tab === 'review'">
        <div class="grid-2 even">
          <div>
            <h3>考核方式与状态</h3>
            <div class="kv-row"><span class="k">自评</span><span class="v"><span class="badge" :class="rvState(review && review.self && review.self.state)">{{ rvTxt(review && review.self && review.self.state) }}</span>　{{ perf.myIndicators.length }} 条指标<template v-if="review && review.self && review.self.score != null"> · {{ review.self.score }} 分</template></span></div>
            <div class="kv-row"><span class="k">上级评</span><span class="v"><span class="badge" :class="rvState(review && review.leader && review.leader.state)">{{ rvTxt(review && review.leader && review.leader.state) }}</span>　上级：{{ perf.superior }}<template v-if="review && review.leader && review.leader.score != null"> · {{ review.leader.score }} 分</template></span></div>
            <div class="kv-row"><span class="k">360 环评</span><span class="v"><span class="badge" :class="rvState(review && review.peers && review.peers.state)">{{ rvTxt(review && review.peers && review.peers.state) }}</span>　<template v-if="review && review.peers && review.peers.invited">{{ review.peers.invited }} 位协作方</template><template v-else>未邀请协作方</template></span></div>
            <div class="kv-row"><span class="k">绩效结果</span><span class="v">{{ review && review.result ? review.result : "—" }}</span></div>
            <div v-if="review && review.self && review.self.text" class="small" style="margin-top: 6px"><b>自评要点：</b>{{ review.self.text }}</div>
            <div v-if="review && review.leader && review.leader.text" class="small" style="margin-top: 4px"><b>上级评语：</b>{{ review.leader.text }}</div>
          </div>
          <div>
            <h3>我的指标（待评分）</h3>
            <div v-for="(x, i) in perf.myIndicators" :key="i" class="ind">
              <div class="ind-head"><b>{{ x.title }}</b><span class="weight">{{ x.weight }}%</span></div>
              <div class="small muted" style="margin-top: 4px">
                自评：{{ review && review.itemScores && review.itemScores[i] ? review.itemScores[i].self : "—" }} · 上级评：{{ review && review.itemScores && review.itemScores[i] ? review.itemScores[i].leader : "—" }}
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- 复盘 -->
      <template v-else>
        <div class="grid-2 even">
          <div>
            <h3>绩效面谈记录</h3>
            <textarea v-model="retroNote" rows="5" style="width: 100%" placeholder="面谈要点：本周期亮点、不足、下期方向…"></textarea>
            <div style="margin-top: 8px"><button class="btn primary small" @click="saveRetro">保存复盘记录</button></div>
            <div class="mt14">
              <h3>差距分析（技能档案）</h3>
              <div v-for="g in perf.gaps" :key="g.skill" class="kv-row">
                <span class="k">{{ g.text }}</span>
                <span class="v">L{{ g.now }} → <b>L{{ g.target }}</b></span>
              </div>
            </div>
          </div>
          <div>
            <h3>下期目标建议</h3>
            <div v-for="(g, i) in perf.nextGoals" :key="i" class="sugg-row">
              <span class="badge info">建议 {{ i + 1 }}</span>
              <span class="s-text">{{ g }}</span>
            </div>
            <p class="small muted" style="margin-top: 8px">已确认 AI 技能证据 {{ confirmedSug }} 条 → 复盘后回流技能档案。</p>
          </div>
        </div>

        <div class="mt14">
          <h3>领导反馈与改进建议 <span class="hint">{{ feedbacks.length }} 条</span></h3>
          <div v-for="f in feedbacks" :key="f.id" class="ev-row">
            <span class="ev-tag">{{ f.at }}</span>
            <span>
              <b>{{ f.toName || f.to }}</b> ← {{ f.by }}：{{ f.text }}
              <span v-if="f.skill" class="small muted">（{{ fbSkillName(f.skill) }}<template v-if="f.targetLevel"> → L{{ f.targetLevel }}</template>）</span>
            </span>
          </div>
          <p v-if="!feedbacks.length" class="small muted">还没有反馈记录。</p>
          <div v-if="canFeedback" class="mt14" style="display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-start">
            <select v-model="fbForm.to">
              <option value="" disabled>选择成员</option>
              <option v-for="p in D.people" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
            <select v-model="fbForm.skill">
              <option value="">（不指定技能）</option>
              <option v-for="s in D.skills" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
            <select v-model.number="fbForm.targetLevel">
              <option :value="0">目标等级（可选）</option>
              <option v-for="l in 5" :key="l" :value="l">L{{ l }}</option>
            </select>
            <textarea v-model="fbForm.text" rows="2" placeholder="写一条改进建议（对齐员工天赋树的目标）…" style="flex: 1; min-width: 240px"></textarea>
            <button class="btn primary small" :disabled="store.busy" @click="addFeedback">提交反馈</button>
          </div>
          <div v-if="canFeedback && fbTargetAspir.length" class="small muted" style="margin-top: 6px">
            该成员的成长目标：
            <span v-for="a in fbTargetAspir" :key="a.sid" style="margin-right: 8px">🎯 {{ a.name }} → L{{ a.targetLevel }}（{{ a.by === "self" ? "本人自选" : "领导推荐" }}）</span>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
