<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const plugins = computed(() => D.value.plugins || []);
const tenantName = computed(() => (D.value.meta && D.value.meta.tenant ? D.value.meta.tenant.name : ""));
const isAdmin = computed(() => store.role === "admin");
// 每个插件独立 busy：安装/卸载互不阻塞，也不锁全局 store.busy
const busy = ref({});
function isBusy(id) {
  return !!busy.value[id];
}

const KIND_TXT = { collector: "个人采集", jd: "招聘 JD", reference: "基准数据" };
const installedIds = computed(() => plugins.value.filter((p) => p.installed).map((p) => p.id));

// 页面配置弹窗
const cfgPlugin = ref(null);
const cfgForm = ref({});

function cfgItem(p, key) {
  return (p.config || []).find((c) => c.key === key) || {};
}
function isSecretKey(p, key) {
  return cfgItem(p, key).type === "secret" || /token|secret|cookie|password/i.test(key);
}
function preview(p, key) {
  const v = p.values && p.values[key];
  if (!v) return "";
  if (isSecretKey(p, key)) return `••••（${String(v).length} 位）`;
  const s = String(v);
  return s.length > 36 ? s.slice(0, 36) + "…" : s;
}
function openConfig(p) {
  cfgPlugin.value = p;
  cfgForm.value = {};
  for (const c of p.config || []) cfgForm.value[c.key] = (p.values && p.values[c.key]) || "";
}

async function runPlugin(id, fn, okMsg) {
  if (!isAdmin.value || isBusy(id)) return;
  busy.value = { ...busy.value, [id]: true };
  try {
    await fn();
    if (okMsg) store.toast(okMsg, "ok");
    await store.load();
  } catch (e) {
    store.toast(e.message || "操作失败", "error");
  } finally {
    const next = { ...busy.value };
    delete next[id];
    busy.value = next;
  }
}
async function install(p) {
  const extra = p.install && p.install.command ? "（正在执行安装脚本…）" : "";
  await runPlugin(p.id, () => api.installPlugin(p.id), `已安装插件：${p.name}${extra}`);
}
async function uninstall(p) {
  await runPlugin(p.id, () => api.setPlugins(installedIds.value.filter((x) => x !== p.id)), `已卸载插件：${p.name}`);
}

async function saveConfig() {
  if (!cfgPlugin.value) return;
  const out = await store.run(() => api.savePluginConfig(cfgPlugin.value.id, cfgForm.value), `插件配置已保存：${cfgPlugin.value.name}`);
  if (out) cfgPlugin.value = null;
}

function entryText(p) {
  if (!p.entry) return "—（数据 / 模块）";
  if (p.entry.type === "script") return `脚本：${p.entry.command || ""}`;
  if (p.entry.type === "agent") return "Agent 按 README 取数";
  return p.entry.type;
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>插件 <span class="hint">数据源接入 · {{ tenantName }}</span></h1>
      </div>
    </div>

    <div class="grid-2 even plugin-grid">
      <div v-for="p in plugins" :key="p.id" class="card plugin-card" :class="{ off: !p.installed }">
        <div class="pc-head">
          <div>
            <b>{{ p.name }}</b>
            <span class="small muted"> · {{ p.id }} v{{ p.version || "0.0.0" }}</span>
          </div>
          <span class="badge" :class="p.installed ? 'ok' : 'info'">{{ p.installed ? "已安装" : "未安装" }}</span>
        </div>
        <p class="small" style="margin: 6px 0">{{ p.description }}</p>
        <div class="small muted">{{ KIND_TXT[p.kind] || p.kind }} · {{ entryText(p) }}</div>
        <div class="small muted" v-if="p.outputs && p.outputs.length">产物：<code>{{ p.outputs.join(", ") }}</code></div>
        <div class="small muted" v-if="p.capabilities && p.capabilities.length">
          能力：<span v-for="c in p.capabilities" :key="c" class="tag" style="margin-right: 4px">{{ c }}</span>
        </div>
        <div class="small muted" v-if="p.config && p.config.length" style="margin-top: 4px">
          <div><b>需要配置：</b></div>
          <div v-for="c in p.config" :key="c.key" :title="c.how">
            <span class="tag">{{ c.type }}</span> {{ c.label }}{{ c.required ? "（必需）" : "" }} —
            <template v-if="p.configured && p.configured[c.key]">
              <span style="color: #15803d">已配置</span>
              <span v-if="p.values" class="muted"> {{ preview(p, c.key) }}</span>
            </template>
            <span v-else style="color: #b45309">未配置</span>
          </div>
        </div>
        <div class="small muted">
          适用租户：{{ (p.tenants || ["*"]).join(", ") }}<span v-if="!p.compatible">（不兼容当前租户）</span>
        </div>
        <div style="margin-top: 8px; display: flex; gap: 8px" v-if="isAdmin">
          <button v-if="!p.installed" class="btn small primary" :disabled="isBusy(p.id) || !p.compatible" @click="install(p)">{{ isBusy(p.id) ? "安装中…" : "安装" }}</button>
          <button v-else class="btn small" :disabled="isBusy(p.id)" @click="uninstall(p)">{{ isBusy(p.id) ? "卸载中…" : "卸载" }}</button>
          <button v-if="p.config && p.config.length" class="btn small" @click="openConfig(p)">配置</button>
        </div>
      </div>
    </div>

    <div class="card mt14">
      <h3>开发新插件</h3>
      <ol class="small" style="margin: 0 0 0 18px">
        <li>复制模板：<code>cp -r plugins/_template plugins/&lt;你的id&gt;</code></li>
        <li>改 <code>plugin.json</code>：<code>id</code> 必须 = 目录名，<code>tenants</code> 填你的租户（或 <code>["*"]</code>）</li>
        <li>实现采集：<code>script</code>（脚本写 <code>$OUT</code>）/ <code>agent</code>（README 取数步骤）/ <code>reference</code>（数据）</li>
        <li>在 <code>server/data/tenants/&lt;tenant&gt;/plugins.json</code> 的 <code>installed</code> 加 id（或管理员在本页安装）</li>
        <li>需要用户填的参数写进 <code>plugin.json</code> 的 <code>config</code>，本页会生成配置表单</li>
      </ol>
      <p class="small muted" style="margin: 8px 0 0">
        完整标准（清单字段 / 入口类型 / 产物契约 / config / 目录结构）：仓库内 <code>plugins/README.md</code>。
      </p>
    </div>

    <div v-if="cfgPlugin" class="modal-mask" @click.self="cfgPlugin = null">
      <div class="modal" style="width: 560px">
        <h3>配置插件 · {{ cfgPlugin.name }} <span class="hint">{{ cfgPlugin.id }}</span></h3>
        <div v-for="c in cfgPlugin.config" :key="c.key" class="form-row">
          <label>{{ c.label }}<span v-if="c.required"> *</span> <span class="small muted">（{{ c.type }}）</span></label>
          <input v-model="cfgForm[c.key]" :placeholder="c.default || c.where" :type="c.type === 'secret' ? 'password' : 'text'" />
          <span class="small muted">{{ c.how }}</span>
        </div>
        <p class="small muted" style="margin: 8px 0 0">配置保存在运行时数据（不进仓库）；留空即清除该项。</p>
        <div class="modal-actions">
          <button class="btn" @click="cfgPlugin = null">取消</button>
          <button class="btn primary" :disabled="store.busy" @click="saveConfig">保存</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.plugin-grid { gap: 12px; }
.plugin-card.off { opacity: 0.72; }
.pc-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
</style>
