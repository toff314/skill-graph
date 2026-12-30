<script setup>
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { useAppStore } from "../store.js";
import { api } from "../api.js";
import { orgTreeOptions } from "../helpers.js";

const store = useAppStore();
const router = useRouter();
const D = computed(() => store.data);
const hasRoles = computed(() => (D.value.roles || []).length > 0);

const form = ref({ name: "", role: "", gradeP: "", gradeT: "", unit: "", orgId: "", email: "", load: 60 });
const hasOrgs = computed(() => (D.value.orgs || []).length > 0);
const orgs = computed(() => orgTreeOptions(D.value.orgs));
const resume = ref(null);
const busy = ref(false);

function pickResume(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) return (resume.value = null);
  if (f.size > 5 * 1024 * 1024) {
    store.toast("简历文件不能超过 5MB", "error");
    e.target.value = "";
    return (resume.value = null);
  }
  resume.value = f;
}

async function fileToBase64(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) bin += String.fromCharCode(...buf.subarray(i, i + chunk));
  return btoa(bin);
}

async function submit() {
  const f = form.value;
  if (!f.name.trim()) return store.toast("姓名必填", "error");
  if (!f.role) return store.toast("请选择岗位", "error");
  busy.value = true;
  try {
    const body = {
      name: f.name.trim(),
      role: f.role,
      email: (f.email || "").trim(),
      gradeP: (f.gradeP || "").trim(),
      gradeT: (f.gradeT || "").trim(),
      ...(f.orgId ? { orgId: f.orgId } : { unit: (f.unit || "").trim() }),
      load: Number(f.load) || 60,
    };
    if (resume.value) body.resume = { filename: resume.value.name, base64: await fileToBase64(resume.value) };
    const out = await store.run(() => api.onboarding(body), resume.value ? "初始化完成，已导入简历技能（待确认）" : "初始化完成");
    if (out) router.replace("/profile");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="login-wrap">
    <div class="card login-card" style="width: 560px">
      <div class="login-brand">
        <div class="logo">SG</div>
        <div>
          <b>初始化问卷</b>
        </div>
      </div>

      <div class="form-row"><label>姓名 *</label><input v-model="form.name" placeholder="例如：张三" /></div>
      <div class="form-row">
        <label>岗位 *</label>
        <select v-if="hasRoles" v-model="form.role">
          <option value="" disabled>请选择</option>
          <option v-for="r in D.roles" :key="r.id" :value="r.id">{{ r.name }}</option>
        </select>
        <input v-else v-model="form.role" placeholder="例如：后端开发 / 安全研究（岗位词典待导入，先手填）" />
      </div>
      <div class="form-grid">
        <div class="form-row"><label>职级 P</label><input v-model="form.gradeP" placeholder="P3" /></div>
        <div class="form-row"><label>职级 T</label><input v-model="form.gradeT" placeholder="T7" /></div>
      </div>
      <div class="form-grid">
        <div class="form-row">
          <label>团队 / 部门</label>
          <select v-if="hasOrgs" v-model="form.orgId">
            <option value="" disabled>请选择</option>
            <option v-for="o in orgs" :key="o.id" :value="o.id">{{ o.label }}</option>
          </select>
          <input v-else v-model="form.unit" placeholder="例如：云安全" />
        </div>
        <div class="form-row"><label>当前负荷 %</label><input v-model.number="form.load" type="number" min="0" max="100" /></div>
      </div>
      <div class="form-row"><label>邮箱</label><input v-model="form.email" /></div>
      <div class="form-row">
        <label>简历（可选）</label>
        <input type="file" accept=".pdf,.docx,.txt,.md" @change="pickResume" />
<span class="small muted">支持 PDF / DOCX / TXT / MD，≤ 5MB</span>
      </div>

      <button class="btn primary" style="width: 100%" :disabled="busy || store.busy" @click="submit">提交并进入系统</button>
    </div>
  </div>
</template>
