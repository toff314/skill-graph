import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";

// AC-006：本文件与 tests/onet.test.js 由 npm test（node --test tests/*.test.js）全量跑通
process.env.SKILLGRAPH_AI_DISABLED = "1";
process.env.SKILLGRAPH_SGREP_DISABLED = "1";
process.env.SKILLGRAPH_TENANT = "demo"; // demo 租户已装 onet 插件

const tmpFile = path.join(os.tmpdir(), `skill-graph-onet-test-${Date.now()}.json`);
const store = createStore(tmpFile);
const app = createApp(store);
let server;
let base;
const tokens = new Map();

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

test("AC-001 onet: 未登录 401，非 COE 写操作 403", async () => {
  const anon = await req("GET", "/api/onet/overview", undefined, null);
  assert.equal(anon.status, 401);
  const noPerm = await req(
    "POST",
    "/api/onet/anchors/confirm",
    { skillId: "SEC04", soc: "15-1252.00", element: "Kubernetes", kind: "tech" },
    "employee"
  );
  assert.equal(noPerm.status, 403);
  const noPerm2 = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "employee");
  assert.equal(noPerm2.status, 403);
});

test("AC-001 onet: 未装 onet 插件时 400 ONET_NOT_INSTALLED 且 roleHints 回退", async () => {
  const saved = store.data.pluginInstalled;
  store.data.pluginInstalled = saved.filter((x) => x !== "onet");
  try {
    const r = await req("GET", "/api/onet/overview");
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "ONET_NOT_INSTALLED");
    const boot = (await req("GET", "/api/bootstrap")).json.data;
    assert.deepEqual(boot.interest.roleHints.backend, ["I", "C"]);
  } finally {
    store.data.pluginInstalled = saved;
  }
});

test("AC-002 onet: overview 统计 + 6 岗位；baseline 列出要素；未知岗位 400", async () => {
  const ov = await req("GET", "/api/onet/overview");
  assert.equal(ov.status, 200);
  assert.equal(ov.json.data.stats.occupations, 1016);
  assert.equal(ov.json.data.roles.length, 6);
  assert.ok(ov.json.data.roles.every((r) => r.soc && r.title));

  for (const r of ov.json.data.roles) {
    const rb = await req("GET", `/api/onet/baseline/${r.id}`);
    assert.equal(rb.status, 200, `${r.id} 基线可列出`);
    assert.ok(rb.json.data.items.length > 0, `${r.id} 基线 items 不为空`);
  }

  const b = await req("GET", "/api/onet/baseline/backend");
  assert.equal(b.status, 200);
  assert.equal(b.json.data.soc.code, "15-1252.00");
  assert.ok(b.json.data.items.length > 0);
  assert.ok(b.json.data.items.some((x) => x.skillId === null && x.action === null));

  const bad = await req("GET", "/api/onet/baseline/unknown");
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "VALIDATION");
});

test("AC-003 onet: COE 确认锚点写 refs / onetAlign，基线出现 add，重复确认不重复写", async () => {
  const NEW_REF = "15-1252 Software Developers — Technology: Kubernetes";
  const before = await req("GET", "/api/onet/baseline/backend");
  assert.ok(!before.json.data.diffs.some((x) => x.skillId === "SEC04"));

  const a0 = await req("GET", "/api/onet/anchors");
  assert.equal(a0.status, 200);
  assert.ok(Array.isArray(a0.json.data.candidates));
  assert.equal(a0.json.data.confirmed.length, 0);
  const ov0 = await req("GET", "/api/onet/overview");
  assert.equal(ov0.json.data.align.confirmed, 0);

  const boot0 = (await req("GET", "/api/bootstrap")).json.data;
  const refsBefore = (boot0.skills.find((s) => s.id === "SEC04").refs || []).length;

  const body = { skillId: "SEC04", soc: "15-1252.00", element: "Kubernetes", kind: "tech", source: "rule" };
  const conf = await req("POST", "/api/onet/anchors/confirm", body, "coe");
  assert.equal(conf.status, 200);
  assert.equal(conf.json.data.align.skillId, "SEC04");
  assert.equal(conf.json.data.ref.text, NEW_REF);

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  const sk = boot.skills.find((s) => s.id === "SEC04");
  assert.equal((sk.refs || []).length, refsBefore + 1, "demo 的 SEC04 本来就有一条含 Kubernetes 的 refs，这里按 +1 断言");
  assert.equal((sk.refs || []).filter((r) => r.text === NEW_REF).length, 1);
  assert.ok((boot.onetAlign || []).some((a) => a.skillId === "SEC04" && a.element === "Kubernetes"));
  assert.ok(boot.audits.some((a) => a.action === "onet.anchor.confirm"));

  const a1 = await req("GET", "/api/onet/anchors");
  assert.equal(a1.json.data.confirmed.length, 1);
  assert.equal(a1.json.data.confirmed[0].skillId, "SEC04");
  assert.ok(a1.json.data.confirmed[0].title.length > 0);
  assert.ok(!a1.json.data.candidates.some((c) => c.skillId === "SEC04" && c.element === "Kubernetes"));
  const ov1 = await req("GET", "/api/onet/overview");
  assert.equal(ov1.json.data.align.confirmed, 1);

  const after = await req("GET", "/api/onet/baseline/backend");
  const d = after.json.data.diffs.find((x) => x.skillId === "SEC04");
  assert.ok(d && d.action === "add" && d.baseline === 2);

  const again = await req("POST", "/api/onet/anchors/confirm", body, "coe");
  assert.equal(again.status, 200);
  const boot2 = (await req("GET", "/api/bootstrap")).json.data;
  const sk2 = boot2.skills.find((s) => s.id === "SEC04");
  assert.equal((sk2.refs || []).filter((r) => r.text === NEW_REF).length, 1);
  assert.equal((boot2.onetAlign || []).filter((a) => a.skillId === "SEC04" && a.element === "Kubernetes").length, 1);
});

test("AC-004 onet: 合入差异只升不降 + 审计 onet.baseline.apply", async () => {
  const ap = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "coe");
  assert.equal(ap.status, 200);
  assert.ok(ap.json.data.added.some((x) => x.skillId === "SEC04" && x.to === 2));

  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.ok((boot.roleReqs.backend || []).some(([sid, lv]) => sid === "SEC04" && lv === 2));
  assert.ok(boot.audits.some((a) => a.action === "onet.baseline.apply"));

  const again = await req("POST", "/api/onet/baseline/backend/apply", { skillIds: ["SEC04"] }, "coe");
  assert.equal(again.status, 400);
});

test("AC-005 onet: bootstrap roleHints 用 O*NET 推导（3 字母码）", async () => {
  const boot = (await req("GET", "/api/bootstrap")).json.data;
  assert.deepEqual(boot.interest.roleHints.backend, ["I", "C", "R"]);
  assert.deepEqual(boot.interest.roleHints.pm, ["E", "C", "I"]);
  assert.equal(boot.interest.roleHints.sec.length, 3);
});
