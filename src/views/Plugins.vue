<script setup>
import { computed, ref } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const plugins = computed(() => D.value.plugins || []);
const tenantName = computed(() => (D.value.meta && D.value.meta.tenant ? D.value.meta.tenant.name : ""));
const isAdmin = computed(() => store.role === "admin");
const busy = ref(false);

const KIND_TXT = { collector: "个人采集", jd: "招聘 JD", reference: "基准数据" };
const installedIds = computed(() => plugins.value.filter((p) => p.installed).map((p) => p.id));

async function toggle(p) {
  if (!isAdmin.value || busy.value) return;
  busy.value = true;
  const next = p.installed ? installedIds.value.filter((x) => x !== p.id) : [...installedIds.value, p.id];
  await store.run(() => api.setPlugins(next), p.installed ? `已卸载插件：${p.name}` : `已安装插件：${p.name}`);
  busy.value = false;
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
        <p class="sub">
          插件 = 一类数据源的接入包（<code>plugins/&lt;id&gt;/plugin.json</code>），标准见 <code>plugins/README.md</code>。
          当前租户已安装 {{ installedIds.length }} / {{ plugins.length }} 个。
        </p>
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
        <div class="small muted" v-if="p.requires && p.requires.length">依赖：{{ p.requires.join("；") }}</div>
        <div class="small muted" v-if="p.config && p.config.length" style="margin-top: 4px">
          <div><b>需要配置：</b></div>
          <div v-for="c in p.config" :key="c.key" :title="c.how">
            <span class="tag">{{ c.type }}</span> {{ c.label }}{{ c.required ? "（必需）" : "（可选）" }} — {{ c.where }}
          </div>
        </div>
        <div class="small muted">
          适用租户：{{ (p.tenants || ["*"]).join(", ") }}<span v-if="!p.compatible">（不兼容当前租户）</span>
        </div>
        <div style="margin-top: 8px" v-if="isAdmin">
          <button class="btn small" :class="p.installed ? '' : 'primary'" :disabled="busy || !p.compatible" @click="toggle(p)">
            {{ p.installed ? "卸载" : "安装" }}
          </button>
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
      </ol>
      <p class="small muted" style="margin: 8px 0 0">
        完整标准（清单字段 / 入口类型 / 产物契约 / 目录结构）：仓库内 <code>plugins/README.md</code>。
      </p>
    </div>
  </div>
</template>

<style>
.plugin-grid { gap: 12px; }
.plugin-card.off { opacity: 0.72; }
.pc-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
</style>
