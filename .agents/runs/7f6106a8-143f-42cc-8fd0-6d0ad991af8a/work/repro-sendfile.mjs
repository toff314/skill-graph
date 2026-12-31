import express from "express";
import path from "node:path";
import fs from "node:fs";
const app = express();
const dist = path.join(process.cwd(), ".agents/runs/7f6106a8-143f-42cc-8fd0-6d0ad991af8a/work/fake-dist");
fs.mkdirSync(dist, { recursive: true });
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) return res.sendFile(path.join(dist, "index.html"));
  next();
});
const s = app.listen(0, "127.0.0.1", async () => {
  const port = s.address().port;
  const r = await fetch(`http://127.0.0.1:${port}/some-page`).catch((e) => ({ status: "ERR " + e.message }));
  console.log("status:", r.status);
  s.close();
});
process.on("uncaughtException", (e) => { console.log("UNCAUGHT:", e.message); process.exitCode = 7; });
process.on("unhandledRejection", (e) => { console.log("UNHANDLED:", e.message); process.exitCode = 8; });
