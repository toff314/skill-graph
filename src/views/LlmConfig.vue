<script setup>
import { computed, ref, watch } from "vue";
import { useAppStore } from "../store.js";
import { api } from "../api.js";

const store = useAppStore();
const D = computed(() => store.data);
const llm = computed(() => D.value.llm || {});
const form = ref({ baseUrl: "", apiKey: "", model: "" });

watch(
  llm,
  (v) => {
    form.value = { baseUrl: v.baseUrl || "", apiKey: v.apiKey || "", model: v.model || "" };
  },
  { immediate: true }
);

async function save() {
  await store.run(() => api.saveLlm({ ...form.value }), "模型配置已保存");
}
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>模型配置 <span class="hint">LLM API（Anthropic 兼容）</span></h1>
      </div>
    </div>

    <div class="card" style="max-width: 640px">
      <div class="kv-row">
        <span class="k">状态</span>
        <span class="v">
          <span class="badge" :class="llm.configured ? 'ok' : 'info'">
            {{ llm.configured ? (form.baseUrl || form.apiKey ? "已配置（页面）" : "已配置（环境变量）") : "未配置（AI 拆解走规则）" }}
          </span>
        </span>
      </div>
      <div class="form-row">
        <label>接口地址（baseUrl）</label>
        <input v-model="form.baseUrl" placeholder="例如 https://api.anthropic.com" />
      </div>
      <div class="form-row">
        <label>API Key</label>
        <input v-model="form.apiKey" type="password" placeholder="sk-..." />
      </div>
      <div class="form-row">
        <label>模型（model）</label>
        <input v-model="form.model" placeholder="例如 claude-sonnet-4-5（缺省 k2.6）" />
      </div>
      <button class="btn primary" :disabled="store.busy" @click="save">保存</button>
      <p class="small muted" style="margin: 8px 0 0">存在运行时表（db 的 llm），不进仓库；非管理员看不到配置值。</p>
    </div>
  </div>
</template>
