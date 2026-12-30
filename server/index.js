import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createStore } from "./store.js";
import { createApp } from "./app.js";
import { dbFileFor } from "./seed.js";
import { defaultTenantId } from "./tenant.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

// 采集（GitLab / 绩效 / MCP）用 Node 20+ 的全局 fetch；旧版 Node 下会变成难查的 fetch 报错
if (typeof fetch !== "function") {
  console.error(`[skill-graph] 需要 Node.js ≥ 20（当前 ${process.version}，缺全局 fetch）。请升级 Node 后再启动：nvm use 22`);
  process.exit(1);
}

const tenantId = defaultTenantId();
const dbFile = dbFileFor(tenantId);
const port = Number(process.env.PORT || 19090);

const store = createStore(dbFile);
const app = createApp(store);

// 生产：由同一个服务托管 Vite 构建产物（dist/）
const dist = path.join(root, "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      return res.sendFile(path.join(dist, "index.html"));
    }
    next();
  });
}

app.listen(port, "0.0.0.0", () => {
  console.log(`[skill-graph] server listening on http://0.0.0.0:${port} (tenant=${tenantId}, db=${dbFile})`);
});
