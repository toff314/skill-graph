import { defineStore } from "pinia";
import { api, setTokenGetter } from "./api.js";

const TOKEN_KEY = "sg.token";

export function initAuth() {
  setTokenGetter(() => localStorage.getItem(TOKEN_KEY) || "");
}

export const useAppStore = defineStore("app", {
  state: () => ({
    loading: false,
    error: null,
    data: null,
    role: "",
    token: localStorage.getItem(TOKEN_KEY) || "",
    toasts: [],
    busy: false,
  }),
  actions: {
    setToken(token) {
      this.token = token || "";
      try {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
      } catch {
        /* ignore */
      }
    },
    async load() {
      if (!this.token) {
        this.data = null;
        return;
      }
      this.loading = true;
      try {
        this.data = await api.bootstrap();
        this.role = (this.data.me && this.data.me.role) || "";
        this.error = null;
      } catch (e) {
        this.error = e.message || "加载失败";
        if (e.status === 401) {
          this.setToken("");
          this.data = null;
          this.role = "";
        }
      } finally {
        this.loading = false;
      }
    },
    async login(username, password) {
      const out = await api.login(username, password);
      this.setToken(out.token);
      await this.load();
      return out.user;
    },
    async register(username, password) {
      const out = await api.register(username, password);
      this.setToken(out.token);
      await this.load();
      return out.user;
    },
    async logout() {
      try {
        await api.logout();
      } catch {
        /* ignore */
      }
      this.setToken("");
      this.data = null;
      this.role = "";
      this.error = null;
    },
    toast(text, type = "default") {
      const id = Math.random().toString(36).slice(2);
      this.toasts.push({ id, text, type });
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 4000);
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
