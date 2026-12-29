import test from "node:test";
import assert from "node:assert/strict";
import { loadTenant, listTenants } from "../server/tenant.js";

test("tenants: demo（示例公司）是完整样例；qianxin 已清空为初始环境", () => {
  const q = loadTenant("qianxin");
  const d = loadTenant("demo");
  assert.equal(d.meta.tenant.id, "demo");
  assert.equal(d.meta.name, "示例科技");
  assert.ok(d.skills.length > 0 && d.roles.length === 6 && d.people.length > 0);
  assert.equal(q.skills.length, 0);
  assert.equal(q.roles.length, 0);
  assert.equal(q.people.length, 0);
  assert.equal(q.projects.length, 0);
  assert.ok(q.users.length >= 1 && q.users[0].role === "admin");
  assert.ok(listTenants().includes("qianxin") && listTenants().includes("demo"));
});

test("demo tenant 数据分模块完整（dictionary / roles / grade / evidence / people / projects / perf）", () => {
  const d = loadTenant("demo");
  assert.ok(d.categories.length > 0);
  assert.equal(d.roles.length, 6);
  assert.equal(Object.keys(d.roleReqs).length, 6);
  assert.ok(d.meta.gradeStandards !== undefined); // 职级标准可选，可为空（不阻塞）
  assert.ok(d.meta.evidenceSources.length >= 3);
  assert.ok(d.people.length > 0 && d.projects.length > 0 && d.perf.checkins);
});
