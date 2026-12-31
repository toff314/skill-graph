import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.SKILLGRAPH_AI_DISABLED = "1";
process.env.SKILLGRAPH_SGREP_DISABLED = "1";
process.env.SKILLGRAPH_TENANT = "demo";
const { createStore } = await import("file:///D:/work/skill-graph/server/store.js");
const { createApp } = await import("file:///D:/work/skill-graph/server/app.js");

const work = process.argv[2];
const tmp = path.join(os.tmpdir(), `sg-e2e-${Date.now()}.json`);
const store = createStore(tmp);
const app = createApp(store);
const server = await new Promise((res) => { const s = app.listen(0, "127.0.0.1", () => res(s)); });
const base = `http://127.0.0.1:${server.address().port}`;
const post = (url, body, token) => fetch(base + url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json() }));

for (const [i, f] of ["sample.pdf", "sample.docx"].entries()) {
  const uname = `e2e${i}${Date.now() % 100000}`;
  const reg = await post("/api/auth/register", { username: uname, password: "secret123" });
  const token = reg.json.data.token;
  const resume = { filename: f, base64: fs.readFileSync(path.join(work, f)).toString("base64") };
  const ob = await post("/api/onboarding", { name: `简历测试_${uname}`, role: "backend", gradeP: "P3", gradeT: "T7", resume }, token);
  const p = ob.json.data;
  console.log(f, "-> status", ob.status, "| person", p && p.id, "| resume.skills", p && p.resume && p.resume.skills, "| keywords", p && p.resume && p.resume.keywords);
  if (ob.status !== 200 || !p.resume || !p.resume.skills.length) process.exitCode = 1;
}
server.close();
fs.rmSync(tmp, { force: true });
