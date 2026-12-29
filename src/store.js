import { defineStore } from "pinia";
import { api, setRoleGetter } from "./api.js";

export const useAppStore = defineStore("app", {
  state: () => ({
    loading: true,
    error: null,
    data: null,
    role: localStorage.getItem("sg.role") || "admin",
    toasts: [],
    busy: false,
  }),
  actions: {
    async load() {
      this.loading = true;
      try {
        this.data = await api.bootstrap();
        this.error = null;
      } catch (e) {
        this.error = e.message || "加载失败";
      } finally {
        this.loading = false;
      }
    },
    toast(text, type = "default") {
      const id = Math.random().toString(36).slice(2);
      this.toasts.push({ id, text, type });
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 4000);
    },
    setRole(role) {
      this.role = role;
      localStorage.setItem("sg.role", role);
      setRoleGetter(() => role);
      this.load();
    },
    /** 写操作统一封装：失败 toast，成功 toast + 重新拉取数据 */
    async run(fn, okMsg) {
      this.busy = true;
      try {
        const out = await fn();
        if (okMsg) this.toast(okMsg, "ok");
        await this.load();
        return out;
      } catch (e) {
        this.toast(e.message || "操作失败", "error");
        return null;
      } finally {
        this.busy = false;
      }
    },
  },
});

export function initRole() {
  setRoleGetter(() => {
    try {
      return localStorage.getItem("sg.role") || "admin";
    } catch {
      return "admin";
    }
  });
}
