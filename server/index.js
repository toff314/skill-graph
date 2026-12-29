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
