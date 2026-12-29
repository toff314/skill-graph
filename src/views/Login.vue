<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useAppStore } from "../store.js";

const store = useAppStore();
const router = useRouter();

const mode = ref("login"); // login | register
const form = ref({ username: "", password: "", password2: "" });
const err = ref("");
const busy = ref(false);

async function submit() {
  err.value = "";
  const u = (form.value.username || "").trim();
  if (!u) return (err.value = "请输入用户名");
  if (!form.value.password) return (err.value = "请输入密码");
  if (mode.value === "register" && form.value.password !== form.value.password2) return (err.value = "两次密码不一致");
  busy.value = true;
  try {
    if (mode.value === "login") await store.login(u, form.value.password);
    else await store.register(u, form.value.password);
    await enter();
  } catch (e) {
    err.value = e.message || "操作失败";
  } finally {
    busy.value = false;
  }
}

async function enter() {
  const me = store.data && store.data.me;
  if (!me) return router.replace("/");
  if (me.role !== "admin" && !me.personId) return router.replace("/onboarding");
  const roleDef = (store.data.rbacRoles || []).find((r) => r.id === me.role);
  const first = (roleDef && roleDef.pages && roleDef.pages[0]) || "overview";
  router.replace("/" + first);
}

function switchMode(m) {
  mode.value = m;
  err.value = "";
}
</script>

<template>
  <div class="login-wrap">
    <div class="card login-card">
      <div class="login-brand">
        <div class="logo">SG</div>
        <div>
          <b>SkillGraph</b>
          <div class="small muted">技能图谱 · 排兵布阵 · 绩效闭环</div>
        </div>
      </div>

      <div class="login-tabs">
        <button class="tab-btn" :class="{ active: mode === 'login' }" @click="switchMode('login')">登录</button>
        <button class="tab-btn" :class="{ active: mode === 'register' }" @click="switchMode('register')">注册（普通用户）</button>
      </div>

      <div class="form-row">
        <label>用户名</label>
        <input v-model="form.username" placeholder="用户名" autocomplete="username" @keyup.enter="submit" />
      </div>
      <div class="form-row">
        <label>密码</label>
        <input v-model="form.password" type="password" placeholder="密码" autocomplete="current-password" @keyup.enter="submit" />
      </div>
      <div v-if="mode === 'register'" class="form-row">
        <label>确认密码</label>
        <input v-model="form.password2" type="password" placeholder="再输一次密码" @keyup.enter="submit" />
      </div>
      <p v-if="err" class="login-err">{{ err }}</p>

      <button class="btn primary" style="width: 100%" :disabled="busy" @click="submit">
        {{ mode === "login" ? "登录" : "注册并登录" }}
      </button>

      <p v-if="mode === 'register'" class="small muted" style="margin: 8px 0 0">
        注册后是「普通用户（员工）」，首次登录会进入初始化问卷。
      </p>
      <p v-if="mode === 'login'" class="small muted" style="margin: 8px 0 0">
        初始管理员：admin / admin123（部署时可在 tenants/&lt;租户&gt;/users.json 改）；普通用户请走「注册（普通用户）」。
      </p>
    </div>
  </div>
</template>

<style>
.login-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f1f5f9; }
.login-card { width: 380px; max-width: 92vw; padding: 26px 24px; }
.login-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; }
.login-brand .logo { width: 38px; height: 38px; border-radius: 10px; background: #4f46e5; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; }
.login-tabs { display: flex; gap: 6px; margin-bottom: 14px; }
.login-tabs .tab-btn { flex: 1; }
.login-err { color: #b91c1c; font-size: 12.5px; margin: 6px 0 8px; }
</style>
