import test from "node:test";
import assert from "node:assert/strict";
import { loadTenant, listTenants } from "../server/tenant.js";

test("tenants: qianxin and demo load and differ (no hard-coded company)", () => {
  const q = loadTenant("qianxin");
  const d = loadTenant("demo");
  assert.equal(q.meta.tenant.id, "qianxin");
  assert.equal(d.meta.tenant.id, "demo");
  assert.notEqual(q.meta.org, d.meta.org);
  assert.equal(d.meta.name, "示例科技");
  assert.ok(q.skills.length > 0 && d.skills.length === q.skills.length);
  assert.ok(d.meta.evidenceSources.some((s) => s.name.includes("工时")));
  assert.ok(listTenants().includes("qianxin") && listTenants().includes("demo"));
});

test("tenant data is split into modules (dictionary / roles / grade / evidence / people / projects / perf)", () => {
  const q = loadTenant("qianxin");
  assert.ok(q.categories.length > 0);
  assert.equal(q.roles.length, 6);
  assert.equal(Object.keys(q.roleReqs).length, 6);
  assert.ok(q.meta.gradeStandards && q.meta.gradeStandards.security);
  assert.ok(q.meta.evidenceSources.length >= 3);
  assert.ok(q.people.length > 0 && q.projects.length > 0 && q.perf.checkins);
});
