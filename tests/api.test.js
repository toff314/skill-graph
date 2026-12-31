import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";
import { scoreInterest } from "../server/interest.js";

process.env.SKILLGRAPH_AI_DISABLED = "1";
process.env.SKILLGRAPH_SGREP_DISABLED = "1"; // 测试不走 sgrep 子进程（降级本地相似度）
// 测试用「示例公司」完整样例租户（qianxin 已清空为初始环境）
process.env.SKILLGRAPH_TENANT = "demo";

const tmpFile = path.join(os.tmpdir(), `skill-graph-test-${Date.now()}.json`);
const store = createStore(tmpFile);
const app = createApp(store);
let server;
let base;

const tokens = new Map();

/** 登录（账号名=角色名，密码=角色名+123，见 tenants/<t>/users.json） */
async function tokenFor(role) {
  if (!tokens.has(role)) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: role, password: `${role}123` }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(`login failed for ${role}: ${JSON.stringify(j)}`);
    tokens.set(role, j.data.token);
  }
  return tokens.get(role);
}

async function req(method, url, body, role = "admin") {
  const headers = { "Content-Type": "application/json" };
  if (role !== null) headers.Authorization = `Bearer ${await tokenFor(role)}`;
  const resp = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await resp.json();
  return { status: resp.status, json };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(() => {
  server && server.close();
  try {
    fs.unlinkSync(tmpFile);
  } catch {}
});

test("bootstrap returns data and roles", async () => {
  const { status, json } = await req("GET", "/api/bootstrap");
  assert.equal(status, 200);
  assert.equal(json.ok, true);
  assert.ok(Array.isArray(json.data.skills) && json.data.skills.length > 0);
  assert.ok(Array.isArray(json.data.rbacRoles) && json.data.rbacRoles.length >= 4);
  for (const r of json.data.rbacRoles) {
    assert.ok(Array.isArray(r.pages) && r.pages.length > 0);
    assert.ok(["用户端", "管理端"].includes(r.portal));
  }
});

test("permissions: employee cannot create project, admin can", async () => {
  const denied = await req("POST", "/api/projects", { name: "无权限项目" }, "employee");
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error.code, "FORBIDDEN");

  const created = await req("POST", "/api/projects", { name: "测试项目", description: "K8s 容器安全 与 CI/CD" }, "admin");
  assert.equal(created.status, 200);
  assert.equal(created.json.ok, true);
  assert.match(created.json.data.id, /^P-NEW/);
});

test("validation: invalid need payload is rejected", async () => {
  const p = (await req("GET", "/api/bootstrap")).json.data.projects[0];
  const bad = await req("PUT", `/api/projects/${p.id}/needs`, { need: [{ skill: "NOPE", min: 9, count: 0 }] });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "VALIDATION");

  const good = await req("PUT", `/api/projects/${p.id}/needs`, { need: [{ skill: "SEC01", min: 3, count: 1 }] });
  assert.equal(good.status, 200);
  assert.equal(good.json.data.need.length, 1);
});

test("ai-suggest falls back to rule mode when disabled", async () => {
  const p = (await req("GET", "/api/bootstrap")).json.data.projects.find((x) => x.id === "P-CLOUD");
  const r = await req("POST", `/api/projects/${p.id}/ai-suggest`);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.mode, "rule");
  assert.ok(r.json.data.suggestions.length > 0);
  for (const s of r.json.data.suggestions) assert.ok(s.skill && s.min >= 1 && s.min <= 5 && s.count >= 1);
});

test("suggestion confirm: works once, second is conflict", async () => {
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  const s = boot.perf.skillSuggestions.find((x) => x.status === "pending");
  const one = await req("POST", `/api/performance/suggestions/${s.id}/confirm`);
  assert.equal(one.status, 200);
  const two = await req("POST", `/api/performance/suggestions/${s.id}/confirm`);
  assert.equal(two.status, 409);
});

test("绩效闭环（M8）：员工可加过程记录 / 保存复盘，manager 也可", async () => {
  const ck = await req("POST", "/api/performance/checkins", { date: "2026-12-20", stage: "过程管理", text: "员工补一条过程记录" }, "employee");
  assert.equal(ck.status, 200);
  const ok = await req("PUT", "/api/performance/retro", { note: "本期亮点：云安全平台 发布" }, "employee");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.retroNote, "本期亮点：云安全平台 发布");
  const mg = await req("PUT", "/api/performance/retro", { note: "主管复盘" }, "manager");
  assert.equal(mg.status, 200);
});

test("skill delete is blocked when in use, allowed when unused", async () => {
  const inUse = await req("DELETE", "/api/skills/SEC01");
  assert.equal(inUse.status, 409);
  assert.equal(inUse.json.error.code, "IN_USE");

  const created = await req("POST", "/api/skills", { name: "临时技能", cat: "通用能力", def: "仅用于测试" });
  assert.equal(created.status, 200);
  const del = await req("DELETE", `/api/skills/${created.json.data.id}`);
  assert.equal(del.status, 200);
});

test("skill type（O*NET 三型：技术 / 知识 / 技能）可创建、可修改，非法值拒绝", async () => {
  const created = await req("POST", "/api/skills", { name: "临时类型技能", cat: "通用能力", def: "仅用于测试", type: "知识" });
  assert.equal(created.status, 200);
  assert.equal(created.json.data.type, "知识");
  const up = await req("PUT", `/api/skills/${created.json.data.id}`, { type: "技术" });
  assert.equal(up.status, 200);
  assert.equal(up.json.data.type, "技术");
  const bad = await req("POST", "/api/skills", { name: "临时类型技能二", cat: "通用能力", def: "x", type: "乱填" });
  assert.equal(bad.status, 400);
  const del = await req("DELETE", `/api/skills/${created.json.data.id}`);
  assert.equal(del.status, 200);
});

test("audit log records writes", async () => {
  const { json } = await req("GET", "/api/audits");
  assert.ok(json.data.length > 0);
  assert.ok(json.data.some((a) => a.action === "project.create"));
});

test("skill candidate: manager submits, coe approves into dictionary", async () => {
  const denied = await req("POST", "/api/skill-candidates", { name: "容器镜像安全" }, "employee");
  assert.equal(denied.status, 403);

  const created = await req("POST", "/api/skill-candidates", { name: "容器镜像安全", cat: "云安全", reason: "项目需要", source: "test" }, "manager");
  assert.equal(created.status, 200);
  assert.equal(created.json.data.name, "容器镜像安全");

  const badApprove = await req("POST", `/api/skill-candidates/${created.json.data.id}/approve`, { def: "" }, "coe");
  assert.equal(badApprove.status, 400);

  const approved = await req("POST", `/api/skill-candidates/${created.json.data.id}/approve`, { def: "容器镜像构建与运行时安全" }, "coe");
  assert.equal(approved.status, 200);
  assert.equal(approved.json.data.name, "容器镜像安全");

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.skills.some((s) => s.name === "容器镜像安全"));
  assert.ok(!boot.skillCandidates.some((c) => c.name === "容器镜像安全"));
});

test("export / import: round-trip works, invalid rejected, non-admin 403", async () => {
  const exp = await req("GET", "/api/export");
  assert.equal(exp.status, 200);
  assert.equal(exp.json.data.format, "skillgraph-export-v1");
  assert.ok(exp.json.data.skills.length > 0);
  assert.ok(exp.json.data.people.length > 0);

  const denied = await req("POST", "/api/import", exp.json.data, "employee");
  assert.equal(denied.status, 403);

  const bad = await req("POST", "/api/import", { ...exp.json.data, skills: [] }, "admin");
  assert.equal(bad.status, 400);

  const imp = await req("POST", "/api/import", exp.json.data, "admin");
  assert.equal(imp.status, 200);
  assert.equal(imp.json.data.skills, exp.json.data.skills.length);

  const boot = await req("GET", "/api/bootstrap");
  assert.equal(boot.json.data.skills.length, exp.json.data.skills.length);
  assert.ok(boot.json.data.audits.some((a) => a.action === "data.import"));
});

test("people: coe can initialize a new user, employee cannot", async () => {
  const denied = await req("POST", "/api/people", { name: "新员工", role: "backend" }, "employee");
  assert.equal(denied.status, 403);

  const bad = await req("POST", "/api/people", { name: "", role: "backend" }, "coe");
  assert.equal(bad.status, 400);

  const created = await req("POST", "/api/people", { name: "新员工", role: "backend", gradeP: "P3", gradeT: "T7", unit: "平台研发组", load: 60 }, "coe");
  assert.equal(created.status, 200);
  const id = created.json.data.id;
  assert.equal(created.json.data.name, "新员工");

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.people.some((p) => p.id === id && p.gradeT === "T7"));
  assert.ok(boot.audits.some((a) => a.action === "people.create"));
});

test("interest: O*NET RIASEC 30 题算分并保存到个人档案", async () => {
  const boot0 = (await req("GET", "/api/bootstrap")).json.data;
  const it = boot0.interest;
  assert.equal(it.questions.length, 30);
  assert.equal(it.dims.length, 6);

  // 所有 I 题给 5、R 题给 4、其余给 1 → I=100、R=75
  const answers = Object.fromEntries(it.questions.map((q) => [q.id, q.dim === "I" ? 5 : q.dim === "R" ? 4 : 1]));
  const scored = scoreInterest(answers, it);
  assert.equal(scored.scores.I, 100);
  assert.equal(scored.scores.R, 75);
  assert.equal(scored.code.slice(0, 2), "IR");

  const saved = await req("POST", "/api/interest/result", scored);
  assert.equal(saved.status, 200);
  assert.equal(saved.json.data.code, scored.code);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.interestResult && boot.interestResult.code.startsWith("IR"), "职业兴趣只存一份（interestResult）");
  assert.ok(boot.audits.some((a) => a.action === "interest.save"));
});

test("resume: 初始化用户时可导入简历，抽取待确认的简历技能证据", async () => {
  const text = "张三 简历：负责云安全架构与 Go 后端开发，熟悉 Kubernetes、MySQL、微服务，云安全平台 合规检查项";
  const created = await req(
    "POST",
    "/api/people",
    { name: "简历用户", role: "backend", resume: { filename: "resume.txt", base64: Buffer.from(text, "utf8").toString("base64") } },
    "coe"
  );
  assert.equal(created.status, 200);
  const p = created.json.data;
  assert.equal(p.resume.file, "resume.txt");
  assert.ok(p.resume.skills.includes("BE01"), "应命中 Go 后端");
  assert.ok(p.resume.skills.includes("SEC04"), "应命中 Kubernetes");

  const be01 = p.skills.BE01;
  assert.equal(be01.status, "pending");
  assert.equal(be01.ev[0].t, "简历");
  assert.ok(be01.ev[0].text.includes("Go"));

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.audits.some((a) => a.action === "resume.import"));

  const bad = await req(
    "POST",
    "/api/people",
    { name: "坏简历", role: "backend", resume: { filename: "x.exe", base64: Buffer.from("abc").toString("base64") } },
    "coe"
  );
  assert.equal(bad.status, 400);
});

test("resume: 重新上传简历重新分析（本人可、他人 403、等级只升不降）", async () => {
  const text = "张三 T7：主导 云安全平台 2.0 云原生流量采集架构（Rust+Go），熟悉 Kubernetes 与 MySQL";
  const up = await req(
    "POST",
    "/api/people/p1/resume",
    { filename: "r.txt", base64: Buffer.from(text, "utf8").toString("base64") },
    "employee"
  );
  assert.equal(up.status, 200);
  assert.ok(["llm", "rule"].includes(up.json.data.mode));
  assert.ok(up.json.data.skills.length > 0);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  const p1 = boot.people.find((p) => p.id === "p1");
  assert.equal(p1.resume.file, "r.txt");
  const sid = up.json.data.skills[0];
  assert.ok(p1.skills[sid].ev.some((e) => e.t === "简历"), "写入简历证据");

  const denied = await req(
    "POST",
    "/api/people/p1/resume",
    { filename: "r.txt", base64: Buffer.from(text, "utf8").toString("base64") },
    "manager"
  );
  assert.equal(denied.status, 403);

  const badFile = await req(
    "POST",
    "/api/people/p1/resume",
    { filename: "x.exe", base64: Buffer.from("abc").toString("base64") },
    "employee"
  );
  assert.equal(badFile.status, 400);
});

test("plugins: 列表接口 + 非管理员不能改安装列表 + 未知插件 400", async () => {
  const list = await req("GET", "/api/plugins", undefined, "employee");
  assert.equal(list.status, 200);
  assert.ok(list.json.data.plugins.some((p) => p.id === "boss" && p.kind === "jd"));
  assert.ok(list.json.data.installed.includes("git"));

  const denied = await req("PUT", "/api/plugins", { installed: ["git"] }, "coe");
  assert.equal(denied.status, 403);

  const bad = await req("PUT", "/api/plugins", { installed: ["no-such-plugin"] }, "admin");
  assert.equal(bad.status, 400);
});


test("权限封口：audits 需 audit:read、export 需 admin、staffing 需 project:write", async () => {
  const yes = async (m, u, b, role) => (await req(m, u, b, role)).status;

  assert.equal(await yes("GET", "/api/audits", undefined, "employee"), 403);
  assert.equal(await yes("GET", "/api/audits", undefined, "manager"), 403);
  assert.equal(await yes("GET", "/api/audits", undefined, "coe"), 200);

  assert.equal(await yes("GET", "/api/export", undefined, "employee"), 403);
  assert.equal(await yes("GET", "/api/export", undefined, "coe"), 403);
  assert.equal(await yes("GET", "/api/export", undefined, "admin"), 200);

  assert.equal(await yes("POST", "/api/staffing/match", { projectId: "P-CLOUD" }, "employee"), 403);
  assert.equal(await yes("POST", "/api/staffing/auto", { projectId: "P-CLOUD" }, "employee"), 403);
  assert.equal(await yes("POST", "/api/staffing/match", { projectId: "P-CLOUD" }, "manager"), 200);
});

test("职业兴趣：结果只有一份（任何登录用户可保存；未登录 401）", async () => {
  const scored = { scores: { R: 1, I: 2, A: 3, S: 4, E: 5, C: 1 }, code: "IES" };

  const anon = await req("POST", "/api/interest/result", scored, null);
  assert.equal(anon.status, 401);

  const emp = await req("POST", "/api/interest/result", scored, "employee");
  assert.equal(emp.status, 200);
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.equal(boot.interestResult.code, "IES");
  assert.equal(boot.interestResult.by, "employee");
});

test("隐私分级：employee 看别人只有技能标签；manager 多负荷；HR/管理员全量", async () => {
  const emp = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  const meE = emp.people.find((p) => p.isMe);
  assert.ok(Object.values(meE.skills).some((s) => s.ev && s.ev.length), "本人应看到证据原文");
  const otherE = emp.people.find((p) => !p.isMe);
  assert.ok(Object.keys(otherE.skills).length > 0, "同事仍能看到技能标签（等级/状态）");
  for (const s of Object.values(otherE.skills)) assert.ok(!s.ev, "同事不应看到 ev 证据");
  assert.equal(otherE.load, undefined, "同事不应看到负荷");
  assert.equal(otherE.gradeT, undefined, "同事不应看到职级");

  const mgr = (await req("GET", "/api/bootstrap", undefined, "manager")).json.data;
  const otherM = mgr.people.find((p) => !p.isMe);
  assert.ok(otherM.load > 0, "主管应看到负荷");
  for (const s of Object.values(otherM.skills)) assert.ok(!s.ev, "主管不应看到 ev 证据");

  const hrbp = (await req("GET", "/api/bootstrap", undefined, "hrbp")).json.data;
  assert.equal(typeof hrbp.people.find((p) => !p.isMe).load, "number", "HRBP 看全量（含负荷）");
  const admin = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
  assert.equal(typeof admin.people.find((p) => !p.isMe).load, "number", "管理员看全量");
});

test("岗位技能矩阵（M2）：HRBP 可维护（role:write），employee 403，未知技能 400", async () => {
  const denied = await req("PUT", "/api/roles/backend/reqs", { reqs: [["BE01", 3]] }, "employee");
  assert.equal(denied.status, 403);
  const bad = await req("PUT", "/api/roles/backend/reqs", { reqs: [["NOPE", 3]] }, "hrbp");
  assert.equal(bad.status, 400);
  const ok = await req("PUT", "/api/roles/backend/reqs", { reqs: [["BE01", 3], ["SEC01", 2]] }, "hrbp");
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json.data, [["BE01", 3], ["SEC01", 2]]);
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.deepEqual(boot.roleReqs.backend, [["BE01", 3], ["SEC01", 2]]);
  assert.ok(boot.audits.some((a) => a.action === "roleReqs.update"));
});

test("plugins: 页面配置全局参数（admin 保存/清空；非 admin 403 且看不到值；未知项 400）", async () => {
  const denied = await req("PUT", "/api/plugins/jixiao/config", { values: { baseUrl: "https://x" } }, "employee");
  assert.equal(denied.status, 403);

  const bad = await req("PUT", "/api/plugins/jixiao/config", { values: { nope: "x" } }, "admin");
  assert.equal(bad.status, 400);

  const missing = await req("PUT", "/api/plugins/nope/config", { values: {} }, "admin");
  assert.equal(missing.status, 404);

  const ok = await req("PUT", "/api/plugins/jixiao/config", { values: { baseUrl: "https://perf.example.com" } }, "admin");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.values.baseUrl, "https://perf.example.com");

  const bootAdmin = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
  const jxA = bootAdmin.plugins.find((p) => p.id === "jixiao");
  assert.equal(jxA.values.baseUrl, "https://perf.example.com");
  assert.equal(jxA.configured.baseUrl, true);

  const bootEmp = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  const jxE = bootEmp.plugins.find((p) => p.id === "jixiao");
  assert.equal(jxE.values, undefined, "非 admin 不返回配置值");
  assert.equal(jxE.configured.baseUrl, true);

  // 留空 = 清空
  const clear = await req("PUT", "/api/plugins/jixiao/config", { values: { baseUrl: "" } }, "admin");
  assert.equal(clear.status, 200);
  const boot2 = (await req("GET", "/api/bootstrap")).json.data;
  assert.equal(boot2.plugins.find((p) => p.id === "jixiao").configured.baseUrl, false);
  assert.ok(boot2.audits.some((a) => a.action === "plugin.config"));
});

test("plugins: 安装=执行安装动作并加入已安装（admin）；employee 403；未知插件 404", async () => {
  const denied = await req("POST", "/api/plugins/git/install", undefined, "employee");
  assert.equal(denied.status, 403);

  const missing = await req("POST", "/api/plugins/nope/install", undefined, "admin");
  assert.equal(missing.status, 404);

  const inst = await req("POST", "/api/plugins/git/install", undefined, "admin");
  assert.equal(inst.status, 200);
  assert.ok(inst.json.data.installed.includes("git"));

  const list = await req("GET", "/api/plugins");
  assert.ok(list.json.data.installed.includes("git"));
  assert.ok(list.json.data.plugins.find((p) => p.id === "git").installed);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.audits.some((a) => a.action === "plugin.install"));
});


test("登录/注册：未登录 401；注册新用户 → 登录 → 首次登录无档案 → onboarding 创建档案", async () => {
  // 未登录
  const anon = await req("GET", "/api/bootstrap", undefined, null);
  assert.equal(anon.status, 401);

  // 错误密码
  const bad = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "wrong" }),
  });
  assert.equal(bad.status, 401);

  // 自助注册（普通用户 employee）
  const uname = `testuser${Date.now() % 100000}`;
  const reg = await req("POST", "/api/auth/register", { username: uname, password: "secret123" }, null);
  assert.equal(reg.status, 200);
  assert.equal(reg.json.data.user.role, "employee");
  assert.equal(reg.json.data.user.personId, null);
  const token = reg.json.data.token;

  // 新用户 bootstrap：me 有、personId 为空（什么都没）
  const boot1 = await fetch(base + "/api/bootstrap", { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.equal(boot1.data.me.username, uname);
  assert.equal(boot1.data.me.personId, null);

  // 首次登录问卷：创建自己的档案并关联账号
  const ob = await fetch(base + "/api/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: `新员工_${uname}`, role: "backend", gradeP: "P3", gradeT: "T7", unit: "平台研发组" }),
  }).then((r) => r.json());
  assert.equal(ob.ok, true);
  assert.ok(ob.data.id);

  const boot2 = await fetch(base + "/api/bootstrap", { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.equal(boot2.data.me.personId, ob.data.id);
  // 再次 onboarding → 409
  const again = await fetch(base + "/api/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "重复", role: "backend" }),
  });
  assert.equal(again.status, 409);

  // 退出后 token 失效
  await fetch(base + "/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const after = await fetch(base + "/api/bootstrap", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(after.status, 401);
});

test("账号：bootstrap 不泄露 users / sessions / pluginConfig；管理员登录后能看配置值", async () => {
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.equal(boot.users, undefined);
  assert.equal(boot.sessions, undefined);
  assert.equal(boot.pluginConfig, undefined);
  assert.equal(boot.me.username, "admin");
});

test("JD 分析 → 一键合入：词典 / 岗位 / 岗位矩阵", async () => {
  // 直接写入测试 store 的 jds（boss-jobs.json 导入入口已移除，日常走 BOSS 登录态拉取）
  store.data.jds = [
    { jobId: "j1", title: "安全架构师", company: "A", city: "北京", salary: "50-80K", experience: "", degree: "", skills: ["云安全", "Kubernetes"], description: "负责云安全架构设计，熟悉 Kubernetes 与渗透测试", url: "", fetchedAt: "" },
    { jobId: "j2", title: "安全运营工程师", company: "B", city: "上海", salary: "", experience: "", degree: "", skills: ["云安全"], description: "安全运营、应急响应、合规", url: "", fetchedAt: "" },
    { jobId: "j3", title: "后端开发工程师", company: "C", city: "", salary: "", experience: "", degree: "", skills: ["Go", "MySQL"], description: "Go 后端开发，微服务，MySQL", url: "", fetchedAt: "" },
    { jobId: "j4", title: "高级后端开发", company: "D", city: "", salary: "", experience: "", degree: "", skills: ["Go", "Redis"], description: "Go/Redis/微服务", url: "", fetchedAt: "" },
  ];

  const an = await req("POST", "/api/jd/analyze", undefined, "admin");
  assert.equal(an.status, 200);
  assert.ok(an.json.data.skills.some((s) => s.name === "云安全" && s.count >= 2));
  const sec = an.json.data.roles.find((r) => r.id === "sec");
  assert.ok(sec && sec.jobs >= 2);
  assert.ok(sec.reqs.some((r) => r.skill === "云安全"));

  const ap = await req("POST", "/api/jd/apply", undefined, "admin");
  assert.equal(ap.status, 200);
  assert.ok(Array.isArray(ap.json.data.addedSkills));

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  // 创建技能前会先搜相似（sgrep 语义+关键词；测试里降级本地相似）：“云安全” 可能作为别名并入已有的「云安全架构」
  const yun = boot.skills.find((s) => s.name === "云安全") || boot.skills.find((s) => (s.aliases || []).includes("云安全"));
  assert.ok(yun, "词典应有「云安全」（或作为别名并入已有技能）");
  assert.ok(boot.roles.some((r) => r.id === "sec"));
  assert.ok((boot.roleReqs.sec || []).some(([sid]) => sid === yun.id), "岗位矩阵应写入该技能");
  assert.ok(boot.audits.some((a) => a.action === "jd.apply"));
  assert.equal(boot.jds.length, 4);
});

test("LLM 配置：仅管理员可读写；不回显给非管理员；不传 apiKey 保留原值", async () => {
  const denied = await req("GET", "/api/settings/llm", undefined, "employee");
  assert.equal(denied.status, 403);

  const bad = await req("PUT", "/api/settings/llm", { model: "x".repeat(100) }, "admin");
  assert.equal(bad.status, 400);

  const ok = await req("PUT", "/api/settings/llm", { baseUrl: "https://api.example.com", apiKey: "sk-test", model: "claude-test" }, "admin");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.configured, true);

  const bootAdmin = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
  assert.equal(bootAdmin.llm.model, "claude-test");
  assert.equal(bootAdmin.llm.configured, true);

  const bootEmp = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  assert.equal(bootEmp.llm.apiKey, undefined, "非管理员不返回 apiKey");
  assert.equal(bootEmp.llm.configured, true);

  const ok2 = await req("PUT", "/api/settings/llm", { model: "claude-test-2" }, "admin");
  assert.equal(ok2.status, 200);
  assert.equal(ok2.json.data.apiKey, "sk-test", "不传 apiKey 保留原值");
  assert.equal(ok2.json.data.model, "claude-test-2");
});

test("我的采集凭据：每人填自己的 token（只本人可见）", async () => {
  const r = await req("PUT", "/api/me/creds", { gitToken: "glpat-xxx", jixiaoToken: "auth-yyy" }, "employee");
  assert.equal(r.status, 200);
  assert.equal(r.json.data.creds.gitToken, "glpat-xxx");

  const bootEmp = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  const me = bootEmp.people.find((p) => p.id === bootEmp.me.personId);
  assert.equal(me.creds.gitToken, "glpat-xxx");

  const bootAdmin = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
  const p1Admin = bootAdmin.people.find((p) => p.id === bootEmp.me.personId);
  assert.equal(p1Admin.creds, undefined, "别人看不到我的 creds");

  // 管理员没档案 → 400
  const noPerson = await req("PUT", "/api/me/creds", { gitToken: "x" }, "admin");
  assert.equal(noPerson.status, 400);

  // 空字符串 = 清空该 token
  const clr = await req("PUT", "/api/me/creds", { gitToken: "" }, "employee");
  assert.equal(clr.status, 200);
  assert.equal(clr.json.data.creds.gitToken, undefined);
  assert.equal(clr.json.data.creds.jixiaoToken, "auth-yyy");
});

test("采集配置：填 MCP 地址保存后自动采集（工时系统 + wiki）→ 摘要 + 技能证据", async () => {
  const http = await import("node:http");
  const mcp = http.createServer((rq, rs) => {
    let body = "";
    rq.on("data", (c) => (body += c));
    rq.on("end", () => {
      if (rq.method === "DELETE") {
        rs.writeHead(200);
        return rs.end("{}");
      }
      let j = {};
      try {
        j = JSON.parse(body || "{}");
      } catch {}
      if (j.method === "initialize") {
        rs.writeHead(200, { "content-type": "application/json", "mcp-session-id": "sess-1" });
        return rs.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: { protocolVersion: "2025-03-26", capabilities: {}, serverInfo: {} } }));
      }
      if (j.method === "notifications/initialized") {
        rs.writeHead(202);
        return rs.end();
      }
      if (j.method === "tools/call") {
        const name = j.params && j.params.name;
        let data = [];
        if (name === "get_work_log_query") data = [{ date: "2026-12-20", content: "云安全平台 云安全 设计", projectName: "云安全平台", hours: 3 }];
        if (name === "confluence_search") data = [{ id: "1", title: "《云安全平台 3.2.0 设计》", url: "u", space: { key: "s" }, content: { value: "Kubernetes 容器安全" } }];
        rs.writeHead(200, { "content-type": "application/json" });
        return rs.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: { content: [{ type: "text", text: JSON.stringify(data) }] } }));
      }
      rs.writeHead(200, { "content-type": "application/json" });
      rs.end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: {} }));
    });
  });
  await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${mcp.address().port}/mcp`;

  try {
    const r = await req("PUT", "/api/me/creds", { tengyunMcpUrl: url, wikiMcpUrl: url }, "employee");
    assert.equal(r.status, 200);
    assert.equal(r.json.data.collect.tengyun.worklogs, 1);
    assert.equal(r.json.data.collect.wiki.pages, 1);

    const boot = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
    const me = boot.people.find((p) => p.id === boot.me.personId);
    assert.equal(me.tengyun.worklogs, 1);
    assert.equal(me.wiki.pages, 1);
    const evTags = Object.values(me.skills).flatMap((s) => (s.ev || []).map((e) => e.t));
    assert.ok(evTags.includes("工时系统"), "应写工时系统证据");
    assert.ok(evTags.includes("Wiki"), "应写 Wiki 证据");
  } finally {
    mcp.close();
  }
});

test("BOSS 扫码登录（COE/管理员）：无会话时 status=none；普通员工 403", async () => {
  const denied = await req("GET", "/api/boss/qr/status", undefined, "employee");
  assert.equal(denied.status, 403);

  const st = await req("GET", "/api/boss/qr/status", undefined, "coe");
  assert.equal(st.status, 200);
  assert.equal(st.json.data.status, "none");

  const denied2 = await req("POST", "/api/boss/qr", undefined, "employee");
  assert.equal(denied2.status, 403);
});

test("BOSS 手机号验证码登录（COE/管理员）：employee 403、手机号 400、无会话 verify 报错", async () => {
  const denied = await req("POST", "/api/boss/sms/send", { phone: "13800138000" }, "employee");
  assert.equal(denied.status, 403);
  const bad = await req("POST", "/api/boss/sms/send", { phone: "123" }, "coe");
  assert.equal(bad.status, 400);
  const noSess = await req("POST", "/api/boss/sms/verify", { code: "123456" }, "coe");
  assert.equal(noSess.status, 500);
});

test("BOSS JD 拉取（用登录态搜关键词）：employee 403；没登录态 400；空关键词 400", async () => {
  const denied = await req("POST", "/api/boss/jd/search", { keyword: "安全" }, "employee");
  assert.equal(denied.status, 403);
  const bad = await req("POST", "/api/boss/jd/search", { keyword: "" }, "coe");
  assert.equal(bad.status, 400);
  const noSession = await req("POST", "/api/boss/jd/search", { keyword: "安全" }, "coe");
  assert.equal(noSession.status, 400);
  assert.equal(noSession.json.error.code, "BOSS_LOGIN");
});

test("技能标准 API：dedupe / standardize（AI 禁用时不改动） / verify 需 skill:write", async () => {
  const dd = await req("POST", "/api/skills/dedupe", {}, "coe");
  assert.equal(dd.status, 200);
  assert.ok(Array.isArray(dd.json.data.merged));

  const st = await req("POST", "/api/skills/standardize", {}, "coe");
  assert.equal(st.status, 200);
  assert.equal(st.json.data.mode, "rule"); // SKILLGRAPH_AI_DISABLED=1 → 不调用 LLM
  assert.equal(st.json.data.updated, 0);

  const v = await req("POST", "/api/skills/SEC01/verify", {}, "coe");
  assert.equal(v.status, 200);
  assert.equal(v.json.data.verified, true);

  const emp = await req("POST", "/api/skills/SEC01/verify", {}, "employee");
  assert.equal(emp.status, 403);
});

test("游戏化：自评 10 + 领导评 10、HRBP 战略、Boss 击杀", async () => {
  // employee 是 p1 本人 → 可自评；不能评别人、不能给领导评
  const s1 = await req("POST", "/api/people/p1/skills/SEC01/rate", { self: 7 }, "employee");
  assert.equal(s1.status, 200);
  assert.equal(s1.json.data.self, 7);
  const deny1 = await req("POST", "/api/people/p2/skills/SEC01/rate", { self: 5 }, "employee");
  assert.equal(deny1.status, 403);
  const deny2 = await req("POST", "/api/people/p1/skills/SEC01/rate", { leader: 9 }, "employee");
  assert.equal(deny2.status, 403);

  // manager 给成员 leader 评
  const l1 = await req("POST", "/api/people/p1/skills/SEC01/rate", { leader: 9 }, "manager");
  assert.equal(l1.status, 200);
  assert.equal(l1.json.data.leader, 9);
  assert.ok(l1.json.data.score >= 16);

  // 评分超出 0–10 → 400 + 中文校验提示
  const tooBig = await req("POST", "/api/people/p1/skills/SEC01/rate", { leader: 11 }, "manager");
  assert.equal(tooBig.status, 400);
  assert.ok(String(tooBig.json.error.message).includes("领导评不能大于 10"), tooBig.json.error.message);
  const tooSmall = await req("POST", "/api/people/p1/skills/SEC01/rate", { self: -1 }, "employee");
  assert.equal(tooSmall.status, 400);
  assert.ok(String(tooSmall.json.error.message).includes("自评不能小于 0"), tooSmall.json.error.message);

  // HRBP 战略视角
  const strat = await req("GET", "/api/team/strategy", undefined, "hrbp");
  assert.equal(strat.status, 200);
  assert.ok(Array.isArray(strat.json.data.teams));
  const deniedStrat = await req("GET", "/api/team/strategy", undefined, "employee");
  assert.equal(deniedStrat.status, 403);

  // Boss 战：血量 / 战力 / 结项击杀
  const boss = await req("GET", "/api/projects/P-CLOUD/boss", undefined, "manager");
  assert.equal(boss.status, 200);
  assert.ok(boss.json.data.maxHp > 0);
  const deniedFinish = await req("POST", "/api/projects/P-CLOUD/boss/finish", {}, "employee");
  assert.equal(deniedFinish.status, 403);
  const fin = await req("POST", "/api/projects/P-CLOUD/boss/finish", {}, "manager");
  assert.equal(fin.status, 200);
  assert.ok(fin.json.data.stats.killed);
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.equal(boot.projects.find((x) => x.id === "P-CLOUD").status, "已完成");
});

test("成长历程 + 关系图 + Neo4j 同步（未装插件 400）", async () => {
  const g = await req("GET", "/api/people/p1/growth", undefined, "employee");
  assert.equal(g.status, 200);
  assert.ok(Array.isArray(g.json.data.history));
  assert.ok(Array.isArray(g.json.data.events));
  assert.ok(g.json.data.history.length > 0, "评分后应有分数变化记录");

  const denied = await req("GET", "/api/people/p2/growth", undefined, "employee");
  assert.equal(denied.status, 403);

  const rel = await req("GET", "/api/graph/relations", undefined, "manager");
  assert.equal(rel.status, 200);
  assert.ok(rel.json.data.nodes.length > 0 && rel.json.data.links.length > 0);

  const deniedSync = await req("POST", "/api/neo4j/sync", {}, "employee");
  assert.equal(deniedSync.status, 403);
  const noPlugin = await req("POST", "/api/neo4j/sync", {}, "admin");
  assert.equal(noPlugin.status, 400);
});

test("BOSS 搜索公司：employee 403；空关键词 400；没登录态 400", async () => {
  const denied = await req("POST", "/api/boss/company/search", { keyword: "示例公司" }, "employee");
  assert.equal(denied.status, 403);
  const bad = await req("POST", "/api/boss/company/search", { keyword: "" }, "coe");
  assert.equal(bad.status, 400);
  const noSession = await req("POST", "/api/boss/company/search", { keyword: "示例公司" }, "coe");
  assert.equal(noSession.status, 400);
  assert.equal(noSession.json.error.code, "BOSS_LOGIN");
});

test("账号归档（管理员）：列表 / 归档后不能登录 / 恢复后可登录；employee 403；不能归档自己", async () => {
  const uname = `arch${Date.now() % 100000}`;
  const reg = await req("POST", "/api/auth/register", { username: uname, password: "secret123" }, null);
  assert.equal(reg.status, 200);
  const uid = reg.json.data.user.id;
  const token = reg.json.data.token;

  const empList = await req("GET", "/api/users", undefined, "employee");
  assert.equal(empList.status, 403);

  const list = await req("GET", "/api/users", undefined, "admin");
  assert.equal(list.status, 200);
  assert.ok(list.json.data.some((u) => u.id === uid && !u.archived));

  // 归档 → 会话立即失效、登录被拒；账号与档案数据仍保留在列表里
  const arch = await req("POST", `/api/users/${uid}/archive`, {}, "admin");
  assert.equal(arch.status, 200);
  const after = await fetch(base + "/api/bootstrap", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(after.status, 401);
  const login = await req("POST", "/api/auth/login", { username: uname, password: "secret123" }, null);
  assert.equal(login.status, 403);

  const list2 = await req("GET", "/api/users", undefined, "admin");
  assert.ok(!list2.json.data.some((u) => u.id === uid), "默认列表不再显示已归档账号");
  const listAll = await req("GET", "/api/users?all=1", undefined, "admin");
  assert.ok(listAll.json.data.find((u) => u.id === uid).archived, "?all=1 仍能看到归档标记（数据保留）");

  // 恢复 → 可再登录
  const un = await req("POST", `/api/users/${uid}/unarchive`, {}, "admin");
  assert.equal(un.status, 200);
  const login2 = await req("POST", "/api/auth/login", { username: uname, password: "secret123" }, null);
  assert.equal(login2.status, 200);

  // 不能归档自己
  const me = list.json.data.find((u) => u.self);
  const deny = await req("POST", `/api/users/${me.id}/archive`, {}, "admin");
  assert.equal(deny.status, 400);
});

test("游戏化面板：/api/people/p1/game + /api/leaderboard", async () => {
  const g = await req("GET", "/api/people/p1/game", undefined, "employee");
  assert.equal(g.status, 200);
  assert.ok(g.json.data.player.level >= 1);
  assert.ok(g.json.data.achievements.total > 0);
  assert.ok(Array.isArray(g.json.data.quests));

  const denied = await req("GET", "/api/people/p2/game", undefined, "employee");
  assert.equal(denied.status, 403);

  const lb = await req("GET", "/api/leaderboard", undefined, "employee");
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.json.data));
});

test("已归档账号：关联成员档案 / 排行榜 / 审计不再出现", async () => {
  const uname = `archp${Date.now() % 100000}`;
  const reg = await req("POST", "/api/auth/register", { username: uname, password: "secret123" }, null);
  assert.equal(reg.status, 200);
  const token = reg.json.data.token;
  const uid = reg.json.data.user.id;

  const ob = await fetch(base + "/api/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: `归档成员_${uname}`, role: "backend" }),
  }).then((r) => r.json());
  assert.equal(ob.ok, true);
  const pid = ob.data.id;

  const a = await req("POST", `/api/users/${uid}/archive`, {}, "admin");
  assert.equal(a.status, 200);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(!boot.people.some((p) => p.id === pid), "归档账号的成员档案不显示");
  assert.ok(!boot.audits.some((x) => x.target === pid), "相关审计不显示");
  const lb = (await req("GET", "/api/leaderboard")).json.data;
  assert.ok(!lb.some((x) => x.id === pid), "排行榜不显示");
});

test("组织架构树：创建 / 挂父级 / 负责人 / 成员归组织 / 删除保护 / 防环", async () => {
  const c = await req("POST", "/api/orgs", { name: "云安全管理部" }, "coe");
  assert.equal(c.status, 200);
  const orgId = c.json.data.id;

  const child = await req("POST", "/api/orgs", { name: "平台研发组", parentId: orgId }, "coe");
  assert.equal(child.status, 200);
  const childId = child.json.data.id;

  const emp = await req("POST", "/api/orgs", { name: "x" }, "employee");
  assert.equal(emp.status, 403);

  // 负责人 = p1
  const lead = await req("PUT", `/api/orgs/${childId}`, { leaderId: "p1" }, "coe");
  assert.equal(lead.status, 200);
  assert.equal(lead.json.data.leaderId, "p1");

  // 防环：上级设到自己的下级 → 400
  const cyc = await req("PUT", `/api/orgs/${orgId}`, { parentId: childId }, "coe");
  assert.equal(cyc.status, 400);

  // p1 归到子组织：orgId → unit 同步
  const up = await req("PUT", "/api/people/p1", { orgId: childId }, "coe");
  assert.equal(up.status, 200);
  assert.equal(up.json.data.orgId, childId);
  assert.equal(up.json.data.unit, "平台研发组");

  // 删除保护：有下级 / 有成员不能删
  assert.equal((await req("DELETE", `/api/orgs/${orgId}`, undefined, "coe")).status, 409);
  assert.equal((await req("DELETE", `/api/orgs/${childId}`, undefined, "coe")).status, 409);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(boot.orgs.some((o) => o.id === childId && o.parentId === orgId), "bootstrap 带组织树");

  // 移走成员 → 删子组织 → 删父组织
  const clear = await req("PUT", "/api/people/p1", { orgId: "" }, "coe");
  assert.equal(clear.status, 200);
  assert.equal((await req("DELETE", `/api/orgs/${childId}`, undefined, "coe")).status, 200);
  assert.equal((await req("DELETE", `/api/orgs/${orgId}`, undefined, "coe")).status, 200);
});

test("排行榜 ?org= 按组织子树筛选", async () => {
  const o = await req("POST", "/api/orgs", { name: "榜单测试组" }, "coe");
  assert.equal(o.status, 200);
  const oid = o.json.data.id;
  const up = await req("PUT", "/api/people/p1", { orgId: oid }, "coe");
  assert.equal(up.status, 200);

  const all = (await req("GET", "/api/leaderboard")).json.data;
  const filtered = (await req("GET", `/api/leaderboard?org=${oid}`)).json.data;
  assert.ok(all.length > 1);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, "p1");

  await req("PUT", "/api/people/p1", { orgId: "" }, "coe");
  await req("DELETE", `/api/orgs/${oid}`, undefined, "coe");
});

test("技能审核：待审核列表 / 本人确认 → self / 主管审核 → verified / 驳回移除", async () => {
  const boot0 = (await req("GET", "/api/bootstrap")).json.data;
  const p1 = boot0.people.find((p) => p.id === "p1");
  const sid = Object.keys(p1.skills || {})[0] || "SEC01";
  const set = await req("PUT", `/api/people/p1/skills/${sid}`, { level: 3, status: "pending" }, "coe");
  assert.equal(set.status, 200);

  assert.equal((await req("GET", "/api/reviews/pending", undefined, "employee")).status, 403);
  const rv = await req("GET", "/api/reviews/pending", undefined, "manager");
  assert.equal(rv.status, 200);
  assert.ok(rv.json.data.items.some((x) => x.pid === "p1" && x.sid === sid && x.status === "pending"));

  const self = await req("POST", `/api/people/p1/skills/${sid}/confirm`, {}, "employee");
  assert.equal(self.status, 200);
  assert.equal(self.json.data.status, "self");

  const deny = await req("POST", `/api/people/p2/skills/${sid}/confirm`, {}, "employee");
  assert.equal(deny.status, 403);

  const ver = await req("POST", `/api/people/p1/skills/${sid}/confirm`, {}, "manager");
  assert.equal(ver.status, 200);
  assert.equal(ver.json.data.status, "verified");

  const rej = await req("POST", `/api/people/p1/skills/${sid}/reject`, {}, "manager");
  assert.equal(rej.status, 200);
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok(!boot.people.find((p) => p.id === "p1").skills[sid], "驳回应从档案移除");
});

test("HRBP 战略规划：缺口建议 → 创建 → 进度 → 更新 → 删除；employee 403", async () => {
  assert.equal((await req("GET", "/api/strategy/plans", undefined, "employee")).status, 403);

  const sug = await req("GET", "/api/strategy/suggest", undefined, "hrbp");
  assert.equal(sug.status, 200);
  assert.ok(Array.isArray(sug.json.data));

  const plan = await req(
    "POST",
    "/api/strategy/plans",
    { title: "2027 技能提升", orgId: null, period: "2027", items: [{ skill: "SEC01", targetLevel: 4, targetCount: 1, action: "培训" }] },
    "hrbp"
  );
  assert.equal(plan.status, 200);
  const id = plan.json.data.id;
  assert.equal(plan.json.data.totalCount, 1);
  assert.equal(typeof plan.json.data.items[0].current, "number");
  assert.equal(typeof plan.json.data.progress, "number");

  const list = await req("GET", "/api/strategy/plans", undefined, "hrbp");
  assert.ok(list.json.data.some((p) => p.id === id));

  const upd = await req("PUT", `/api/strategy/plans/${id}`, { items: [{ skill: "SEC01", targetLevel: 3, targetCount: 2, action: "招聘", state: "已完成" }] }, "hrbp");
  assert.equal(upd.status, 200);
  assert.equal(upd.json.data.items[0].action, "招聘");
  assert.equal(upd.json.data.items[0].state, "已完成");
  assert.equal(upd.json.data.items[0].done, true, "手动标已完成 → done");
  assert.equal(upd.json.data.doneCount, 1);

  const del = await req("DELETE", `/api/strategy/plans/${id}`, undefined, "hrbp");
  assert.equal(del.status, 200);
});

test("账号：管理员可改角色 / 绑定成员档案；manager 绑定有组织的成员后只看本组织（含下级）", async () => {
  const dept = (await req("POST", "/api/orgs", { name: "主管测试部" }, "coe")).json.data;
  const sub = (await req("POST", "/api/orgs", { name: "主管测试子组", parentId: dept.id }, "coe")).json.data;
  const other = (await req("POST", "/api/orgs", { name: "其他测试部" }, "coe")).json.data;
  assert.equal((await req("PUT", "/api/people/p1", { orgId: sub.id }, "coe")).status, 200);
  assert.equal((await req("PUT", "/api/people/p2", { orgId: dept.id }, "coe")).status, 200);
  assert.equal((await req("PUT", "/api/people/p3", { orgId: other.id }, "coe")).status, 200);

  const uname = `mgr${Date.now() % 100000}`;
  const reg = await req("POST", "/api/auth/register", { username: uname, password: "secret123" }, null);
  assert.equal(reg.status, 200);
  const uid = reg.json.data.user.id;
  const token = () => req("POST", "/api/auth/login", { username: uname, password: "secret123" }, null).then((r) => r.json.data.token);
  const as = async (method, url, body) => {
    const r = await fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: await r.json() };
  };

  // 权限与校验
  assert.equal((await req("PUT", `/api/users/${uid}`, { role: "manager" }, "employee")).status, 403);
  assert.equal((await req("PUT", `/api/users/${uid}`, { role: "nope" }, "admin")).status, 400);
  assert.equal((await req("PUT", `/api/users/${uid}`, { personId: "p999" }, "admin")).status, 400);
  const adminSelf = (await req("GET", "/api/users", undefined, "admin")).json.data.find((u) => u.self);
  assert.equal((await req("PUT", `/api/users/${adminSelf.id}`, { role: "employee" }, "admin")).status, 400, "不能改自己的角色");

  // 改角色 manager + 绑定 p2（p2 在父部门）
  const up = await req("PUT", `/api/users/${uid}`, { role: "manager", personId: "p2" }, "admin");
  assert.equal(up.status, 200);
  assert.equal(up.json.data.role, "manager");
  assert.equal(up.json.data.personId, "p2");

  // 同一个成员档案不能绑两个账号（demo 的 employee 账号已经绑了 p1）
  const hrbpUser = (await req("GET", "/api/users", undefined, "admin")).json.data.find((u) => u.username === "hrbp");
  assert.equal((await req("PUT", `/api/users/${hrbpUser.id}`, { personId: "p2" }, "admin")).status, 409);

  // manager 绑定后：本部门 + 子部门可见，其他部门不可见
  const boot = await as("GET", "/api/bootstrap");
  assert.equal(boot.status, 200);
  const ids = boot.json.data.people.map((p) => p.id);
  assert.ok(ids.includes("p1") && ids.includes("p2"), "本部门及子部门成员可见");
  assert.ok(!ids.includes("p3"), "其他组织成员不可见");

  // 上下级详情接口按组织范围校验
  assert.equal((await as("GET", "/api/people/p3/game")).status, 403);
  assert.equal((await as("GET", "/api/people/p3/growth")).status, 403);
  assert.equal((await as("GET", "/api/people/p2/game")).status, 200);
  assert.equal((await as("GET", "/api/people/p1/game")).status, 200, "下级组织成员可见");
  assert.equal((await as("POST", "/api/people/p3/skills/SEC01/rate", { leader: 9 })).status, 403, "不能给组织外成员评分");
  assert.equal((await as("GET", "/api/leaderboard")).json.data.every((x) => x.id === "p1" || x.id === "p2"), true);

  // 清理：解除绑定 + 恢复员工角色 + 还原组织 + 删测试组织
  assert.equal((await req("PUT", `/api/users/${uid}`, { role: "employee", personId: null }, "admin")).status, 200);
  await req("PUT", "/api/people/p1", { orgId: "" }, "coe");
  await req("PUT", "/api/people/p2", { orgId: "" }, "coe");
  await req("PUT", "/api/people/p3", { orgId: "" }, "coe");
  assert.equal((await req("DELETE", `/api/orgs/${sub.id}`, undefined, "coe")).status, 200);
  assert.equal((await req("DELETE", `/api/orgs/${dept.id}`, undefined, "coe")).status, 200);
  assert.equal((await req("DELETE", `/api/orgs/${other.id}`, undefined, "coe")).status, 200);
});

test("BOSS JD 拉取后自动拆技能标签并写回 j.skills（BOSS 接口 skills 为空时）", async () => {
  const origFetch = globalThis.fetch;
  store.data.bossSession = { cookies: [{ name: "bst", value: "x" }], token: "t", at: new Date().toISOString() };
  try {
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes("zhipin.com")) {
        return {
          json: async () => ({
            code: 0,
            zpData: {
              jobList: [
                {
                  encryptJobId: "J-TEST-1",
                  jobName: "云安全架构师",
                  brandName: "测试公司",
                  cityName: "北京",
                  salaryDesc: "30-50K",
                  jobExperience: "3-5年",
                  jobDegree: "本科",
                  skills: [],
                  description: "",
                },
              ],
            },
          }),
        };
      }
      return origFetch(url, opts);
    };
    const out = await req("POST", "/api/boss/jd/search", { keyword: "云安全", detail: false }, "coe");
    assert.equal(out.status, 200);
    assert.equal(out.json.data.fetched, 1);
    assert.ok(out.json.data.jdSkills && out.json.data.jdSkills.updated === 1, "拉取返回拆技能结果");
    const job = store.data.jds.find((x) => x.jobId === "J-TEST-1");
    assert.ok(job, "JD 已入库");
    assert.equal(job.company, "测试公司", "拉取后公司名不丢（BOSS 返回 brandName 字符串）");
    assert.equal(job.salary, "30-50K", "拉取后薪资不丢（BOSS 返回 salaryDesc 字符串）");
    assert.ok(job.skills.includes("云安全"), "拉取后自动从标题/描述拆出技能写入 j.skills");
  } finally {
    globalThis.fetch = origFetch;
    store.data.bossSession = null;
    store.data.jds = store.data.jds.filter((x) => x.jobId !== "J-TEST-1");
  }
});

test("BOSS 按公司拉 JD：company 参数按 brandName 精确过滤", async () => {
  const origFetch = globalThis.fetch;
  store.data.bossSession = { cookies: [{ name: "bst", value: "x" }], token: "t", at: new Date().toISOString() };
  try {
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes("zhipin.com")) {
        return {
          json: async () => ({
            code: 0,
            zpData: {
              jobList: [
                { encryptJobId: "J-COMP-1", jobName: "安全架构师", brandName: "目标公司", cityName: "北京", salaryDesc: "20-30K", jobExperience: "3-5年", jobDegree: "本科", skills: [] },
                { encryptJobId: "J-COMP-2", jobName: "后端开发", brandName: "别的公司", cityName: "北京", salaryDesc: "20-30K", jobExperience: "3-5年", jobDegree: "本科", skills: [] },
              ],
            },
          }),
        };
      }
      return origFetch(url, opts);
    };
    const out = await req("POST", "/api/boss/jd/search", { keyword: "目标公司", company: "目标公司", detail: false }, "coe");
    assert.equal(out.status, 200);
    assert.equal(out.json.data.fetched, 1, "只保留目标公司");
    assert.ok(store.data.jds.some((x) => x.jobId === "J-COMP-1"), "目标公司的 JD 入库");
    assert.ok(!store.data.jds.some((x) => x.jobId === "J-COMP-2"), "别的公司的 JD 不入库");
  } finally {
    globalThis.fetch = origFetch;
    store.data.bossSession = null;
    store.data.jds = store.data.jds.filter((x) => x.jobId !== "J-COMP-1" && x.jobId !== "J-COMP-2");
  }
});

test("JD 公司对标：公司 JD 技能要求 vs 岗位技能矩阵（add / raise 差异）", async () => {
  const origLen = store.data.skills.length;
  const origReqs = JSON.stringify(store.data.roleReqs);
  let k8s = store.data.skills.find((s) => s.name === "Kubernetes");
  if (!k8s) {
    k8s = { id: "SK-TEST-K8S", name: "Kubernetes", cat: "云安全", def: "", src: ["test"], verified: true };
    store.data.skills.push(k8s);
  }
  store.data.roleReqs.backend = [[k8s.id, 1]];
  store.data.jds.push(
    { jobId: "J-BM-1", title: "后端开发工程师", company: "对标公司", city: "北京", salary: "", experience: "", degree: "", skills: [], description: "Kubernetes 与 云安全", url: "", fetchedAt: "" },
    { jobId: "J-BM-2", title: "后端开发工程师", company: "对标公司", city: "北京", salary: "", experience: "", degree: "", skills: [], description: "Kubernetes 平台建设", url: "", fetchedAt: "" }
  );
  try {
    const out = await req("POST", "/api/jd/benchmark", { company: "对标公司" }, "coe");
    assert.equal(out.status, 200);
    assert.equal(out.json.data.jobs, 2);
    const k8s = out.json.data.diffs.find((x) => x.skill === "Kubernetes" && x.roleId === "backend");
    assert.ok(k8s, "有 Kubernetes 差异");
    assert.equal(k8s.action, "raise");
    assert.equal(k8s.ours, 1);
    assert.equal(k8s.theirs, 3);
    const cloud = out.json.data.diffs.find((x) => x.skill === "云安全");
    assert.ok(cloud && cloud.action === "add" && cloud.ours === 0, "词典没要求的 → add");
    // 没 JD 的公司 → 400
    const none = await req("POST", "/api/jd/benchmark", { company: "无 JD 公司" }, "coe");
    assert.equal(none.status, 400);
  } finally {
    store.data.skills.length = origLen;
    store.data.roleReqs = JSON.parse(origReqs);
    store.data.jds = store.data.jds.filter((x) => !String(x.jobId).startsWith("J-BM-"));
  }
});

test("skill 创建/改名/候选：拒绝括号、斜杠、逗号、顿号、与 拼接的技能名和超长名（单个短技能名放行）", async () => {
  for (const name of ["Docker/Kubernetes", "云原生部署（K8s/Helm）", "设计模式、微服务", "Jenkins, Ansible", "数据库与 SQL 优化", "这是一个非常非常长的技能名称已经超过二十个字了"]) {
    const bad = await req("POST", "/api/skills", { name, cat: "通用能力", def: "测试" });
    assert.equal(bad.status, 400, `新增应拒绝：${name}`);
    assert.equal(bad.json.error.code, "VALIDATION");
  }
  const okSkill = await req("POST", "/api/skills", { name: "C++", cat: "通用能力", def: "C++ 语言" });
  assert.equal(okSkill.status, 200, "C++ 这类单个短技能名放行");
  const badRename = await req("PUT", `/api/skills/${okSkill.json.data.id}`, { name: "Jenkins/Ansible" });
  assert.equal(badRename.status, 400, "改名同样校验");
  const del = await req("DELETE", `/api/skills/${okSkill.json.data.id}`);
  assert.equal(del.status, 200);

  const badCand = await req("POST", "/api/skill-candidates", { name: "云原生部署（K8s/Helm）" }, "manager");
  assert.equal(badCand.status, 400, "候选技能名同样校验");
});

test("绩效闭环：当前账号本人采集的 jixiao 数据同步到 bootstrap.perf（考核期 / 指标 / 上级 / stages）", async () => {
  const p = store.data.people.find((x) => x.id === "p1"); // demo 租户 employee 绑定 p1
  const prev = p.jixiao;
  try {
    p.jixiao = {
      period: 83,
      periodName: "2026年度H2绩效考核",
      status: "SelfReview",
      statusLabel: "自评中",
      unit: "平台研发组",
      superior: "李四",
      indicators: [{ title: "CSPM 3.2 开发", proportion: 30 }],
      myIndicators: [{ title: "CSPM 3.2 开发", content: "负责资产台账", proportion: 30 }],
      superiorIndicators: [{ title: "按时交付", content: "按计划交付", proportion: 20 }],
      superiorCount: 1,
      teamTotal: 5,
    };
    const boot = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
    assert.equal(boot.perf.period, "2026年度H2绩效考核");
    assert.equal(boot.perf.status, "自评中");
    assert.equal(boot.perf.superior, "李四");
    assert.equal(boot.perf.myIndicators.length, 1);
    assert.equal(boot.perf.myIndicators[0].weight, 30, "proportion → weight（页面按 % 显示）");
    assert.equal(boot.perf.myIndicators[0].content, "负责资产台账");
    assert.equal(boot.perf.superiorIndicators[0].title, "按时交付");
    assert.ok(boot.perf.stages.some((s) => s.k === "goal" && s.status === "done"), "目标制定已完成（有指标）");
    // 未绑定成员 / 未采 jixiao 的账号仍读租户 perf（demo 样例），不受影响
    const adm = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
    assert.equal(adm.perf.period, "2026年度Q4绩效考核");
  } finally {
    if (prev === undefined) delete p.jixiao;
    else p.jixiao = prev;
  }
});

test("天赋树：员工给自己设成长目标、领导也能给成员设；越权与非法目标被拒", async () => {
  const boot = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  const p1 = boot.people.find((p) => p.id === "p1");
  const sid = Object.keys(p1.skills).find((k) => (p1.skills[k].level || 0) < 5);
  const cur = p1.skills[sid].level || 0;

  const self = await req("POST", "/api/people/p1/aspirations", { skill: sid, targetLevel: cur + 1 }, "employee");
  assert.equal(self.status, 200);
  assert.equal(self.json.data.aspiration.targetLevel, cur + 1);
  assert.equal(self.json.data.aspiration.by, "self");

  // 目标等级必须高于当前等级
  const bad = await req("POST", "/api/people/p1/aspirations", { skill: sid, targetLevel: cur }, "employee");
  assert.equal(bad.status, 400);

  // 普通员工不能给他人设目标
  const deny = await req("POST", "/api/people/p2/aspirations", { skill: sid, targetLevel: 5 }, "employee");
  assert.equal(deny.status, 403);

  // 领导给成员设（by=leader）
  const lead = await req("POST", "/api/people/p1/aspirations", { skill: sid, targetLevel: Math.min(5, cur + 2) }, "manager");
  assert.equal(lead.status, 200);
  assert.equal(lead.json.data.aspiration.by, "leader");

  // targetLevel=0 → 取消目标
  const clear = await req("POST", "/api/people/p1/aspirations", { skill: sid, targetLevel: 0 }, "employee");
  assert.equal(clear.status, 200);
  assert.equal(clear.json.data.aspiration, null);
});

test("绩效反馈：领导给成员写改进建议（可指向技能与目标等级），员工只看到给自己的", async () => {
  const boot = (await req("GET", "/api/bootstrap", undefined, "admin")).json.data;
  const sk = boot.skills[0].id;
  const r = await req("POST", "/api/performance/feedback", { to: "p1", text: "下季度补齐基线检查规则", skill: sk, targetLevel: 4 }, "manager");
  assert.equal(r.status, 200);
  assert.equal(r.json.data.to, "p1");
  assert.equal(r.json.data.skill, sk);
  assert.equal(r.json.data.targetLevel, 4);

  const empDenied = await req("POST", "/api/performance/feedback", { to: "p1", text: "x" }, "employee");
  assert.equal(empDenied.status, 403);

  const empBoot = (await req("GET", "/api/bootstrap", undefined, "employee")).json.data;
  assert.ok(empBoot.perf.feedback.some((f) => f.text.includes("补齐基线检查规则")));
  assert.ok(empBoot.perf.feedback.every((f) => f.to === "p1"));
});
