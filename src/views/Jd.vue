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

// BOSS 直聘登录（COE / 管理员：全局一份登录态，用于 JD 采集）—— 扫码 / 手机号验证码
const showBossQr = ref(false);
const bossMode = ref("qr"); // qr | sms
const bossQr = ref("");
const bossQrMsg = ref("");
let bossQrTimer = null;

// 手机号 + 验证码（极验由服务端用 ttshitu 解）
const smsPhone = ref("");
const smsCode = ref("");
const smsMsg = ref("");
const bossBusy = ref(false);

function switchBossMode(m) {
  bossMode.value = m;
  smsMsg.value = "";
  if (m === "sms") {
    // 停掉扫码轮询 & 关掉扫码用的浏览器（否则 QR 轮询会在短信登录成功后把浏览器关掉）
    clearInterval(bossQrTimer);
    bossQrTimer = null;
    api.bossQrCancel().catch(() => {});
  } else if (m === "qr" && showBossQr.value) {
    openBossQr(); // 切回扫码 → 重新出二维码
  }
}

async function sendBossSms() {
  if (!/^1[3-9]\d{9}$/.test(smsPhone.value.trim())) return store.toast("请输入正确的手机号", "error");
  bossBusy.value = true;
  smsMsg.value = "正在发送验证码（自动过极验）…";
  try {
    await api.bossSmsSend(smsPhone.value.trim());
    smsMsg.value = "验证码已发送，请查收短信";
  } catch (e) {
    smsMsg.value = e.message || "发送失败";
  } finally {
    bossBusy.value = false;
  }
}

async function verifyBossSms() {
  if (!smsCode.value.trim()) return store.toast("请输入验证码", "error");
  bossBusy.value = true;
  smsMsg.value = "登录中…";
  try {
    await api.bossSmsVerify(smsCode.value.trim());
    smsMsg.value = "登录成功";
    showBossQr.value = false;
    store.toast("BOSS 直聘登录成功", "ok");
    await store.load();
  } catch (e) {
    smsMsg.value = e.message || "登录失败";
  } finally {
    bossBusy.value = false;
  }
}

async function openBossQr() {
  showBossQr.value = true;
  bossMode.value = "qr";
  bossQr.value = "";
  bossQrMsg.value = "正在生成二维码…";
  clearInterval(bossQrTimer);
  try {
    const out = await api.bossQrStart();
    bossQr.value = out.qr;
    bossQrMsg.value = "请用 BOSS 直聘 App 扫码登录";
    bossQrTimer = setInterval(async () => {
      try {
        const st = await api.bossQrStatus();
        if (st.status === "ok") {
          clearInterval(bossQrTimer);
          bossQrMsg.value = "登录成功";
          showBossQr.value = false;
          store.toast("BOSS 直聘登录成功", "ok");
          await store.load();
        } else if (st.status === "expired") {
          clearInterval(bossQrTimer);
          bossQrMsg.value = "二维码已过期，请关闭后重新打开";
        } else if (st.status === "error") {
          clearInterval(bossQrTimer);
          bossQrMsg.value = "登录失败：" + (st.error || "");
        }
      } catch {
        /* keep polling */
      }
    }, 2000);
  } catch (e) {
    bossQrMsg.value = e.message || "二维码生成失败";
  }
}
function closeBossQr() {
  clearInterval(bossQrTimer);
  bossQrTimer = null;
  api.bossQrCancel().catch(() => {});
  showBossQr.value = false;
}

const jdKeyword = ref("");
const companyKeyword = ref("");
const companies = ref([]);

async function searchCompany() {
  const kw = companyKeyword.value.trim();
  if (!kw) return store.toast("请输入公司关键词（如：示例公司）", "error");
  busy.value = true;
  try {
    const out = await api.bossCompanySearch({ keyword: kw });
    companies.value = out.companies || [];
    store.toast(`搜索到 ${out.fetched} 家公司（新增 ${out.added}，累计 ${out.total}）`, "ok");
    await store.load();
  } catch (e) {
    store.toast(e.message || "搜索公司失败", "error");
  } finally {
    busy.value = false;
  }
}

async function searchJd() {
  const kw = jdKeyword.value.trim();
  if (!kw) return store.toast("请输入搜索关键词（如：安全架构师）", "error");
  busy.value = true;
  try {
    const out = await api.bossJdSearch({ keyword: kw });
    store.toast(`拉取 JD ${out.fetched} 条：新增 ${out.added}，更新 ${out.updated}（共 ${out.total}）`, "ok");
    analysis.value = null;
    await store.load();
  } catch (e) {
    store.toast(e.message || "拉取失败", "error");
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
    const out = await api.applyJd(analysis.value);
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
        <input v-model="jdKeyword" placeholder="搜索职位，如 安全架构师" style="width: 150px" @keyup.enter="searchJd" />
        <button class="btn primary small" :disabled="busy" @click="searchJd">拉取 JD</button>
        <input v-model="companyKeyword" placeholder="搜索公司，如 示例公司" style="width: 140px" @keyup.enter="searchCompany" />
        <button class="btn ghost small" :disabled="busy" @click="searchCompany">搜索公司</button>
        <button class="btn ghost small" :disabled="busy" title="离线/批量：boss-cli --template 导出的 boss-jobs.json" @click="fileInput.click()">导入 JD（boss-jobs.json）</button>
        <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onFile" />
        <button class="btn ghost small" :disabled="busy" @click="openBossQr">BOSS 扫码登录</button>
        <button v-if="jds.length" class="btn primary small" :disabled="busy" @click="analyze">分析 JD</button>
        <button v-if="analysis" class="btn primary small" :disabled="busy" @click="apply">一键合入词典 / 岗位矩阵</button>
      </div>
    </div>

    <div v-if="companies.length" class="card" style="margin-bottom: 14px">
      <h3>公司搜索结果 <span class="hint">{{ companies.length }} 家</span>
        <button class="btn ghost small" @click="companies = []">收起</button>
      </h3>
      <div v-for="c in companies" :key="c.code || c.name" class="kv-row">
        <span class="k"><b>{{ c.name }}</b></span>
        <span class="v small muted">code {{ c.code || "—" }}</span>
      </div>
    </div>

    <div v-if="!jds.length" class="card">
      <p class="empty">
        还没有 JD 数据 —— 先「BOSS 扫码登录」，再输关键词点「拉取 JD」自动抓（推荐）；或上传 <code>boss-cli --template</code> 导出的 <code>boss-jobs.json</code>。
      </p>
    </div>

    <template v-else>
      <div class="card" style="margin-bottom: 14px">
        <b>已导入 {{ jds.length }} 条 JD</b>
        <span class="small muted"> · 最新抓取：{{ jds[jds.length - 1].fetchedAt || "—" }}</span>
      </div>

      <div v-if="analysis" class="card" style="margin-bottom: 14px">
        <h3>
          分析结果
          <span class="hint">{{ analysis.jobs }} 条 JD · {{ analysis.skills.length }} 个技能 · {{ analysis.roles.length }} 类岗位</span>
          <span class="badge" :class="analysis.mode === 'llm' ? 'ok' : 'info'">{{ analysis.mode === "llm" ? "AI 分析" + (analysis.model ? "（" + analysis.model + "）" : "") : "规则分析" }}</span>
          <span v-if="analysis.error" class="small muted">（LLM 失败，已降级：{{ analysis.error }}）</span>
          <span v-if="analysis.jdSkills" class="small muted" style="margin-left: 8px">
            · 每条 JD 拆技能：{{ analysis.jdSkills.updated }} 条（{{ analysis.jdSkills.mode === "llm" ? "AI" : "规则" }}）
          </span>
        </h3>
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
              <td>
                <span v-for="sk in (j.skills || []).slice(0, 12)" :key="sk" class="tag">{{ sk }}</span>
                <span v-if="!(j.skills || []).length" class="small muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <div v-if="showBossQr" class="modal-mask" @click.self="closeBossQr">
      <div class="modal" style="width: 440px">
        <h3>BOSS 直聘登录 <span class="hint">COE / 管理员 · 全局一份登录态</span></h3>
        <div class="tabs" style="margin-bottom: 12px">
          <button class="tab-btn" :class="{ active: bossMode === 'qr' }" @click="switchBossMode('qr')">扫码登录</button>
          <button class="tab-btn" :class="{ active: bossMode === 'sms' }" @click="switchBossMode('sms')">手机号验证码</button>
        </div>

        <div v-if="bossMode === 'qr'" style="text-align: center">
          <img v-if="bossQr" :src="bossQr" alt="qr" style="width: 260px; height: 260px; border: 1px solid #e2e8f0; border-radius: 8px" />
          <p class="small muted" style="margin: 8px 0">{{ bossQrMsg }}</p>
        </div>

        <div v-else>
          <div class="form-row"><label>手机号</label><input v-model="smsPhone" placeholder="手机号（+86）" /></div>
          <button class="btn primary small" :disabled="bossBusy" @click="sendBossSms">发送验证码</button>
          <div class="form-row" style="margin-top: 10px"><label>验证码</label><input v-model="smsCode" placeholder="短信验证码" /></div>
          <button class="btn primary small" :disabled="bossBusy" @click="verifyBossSms">登录</button>
          <p class="small muted" style="margin: 8px 0 0">{{ smsMsg }}</p>
        </div>

        <div class="modal-actions">
          <button class="btn" @click="closeBossQr">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>
