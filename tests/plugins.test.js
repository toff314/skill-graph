import test from "node:test";
import assert from "node:assert/strict";
import { listPlugins, readTenantInstalled, pluginsForTenant } from "../server/plugins.js";

test("plugins: 扫描 plugins/ 清单，字段完整且 id = 目录名", () => {
  const list = listPlugins();
  const ids = list.map((p) => p.id);
  for (const id of ["tengyun", "jixiao", "wiki", "git", "resume", "boss", "onet"]) {
    assert.ok(ids.includes(id), `缺少插件 ${id}`);
  }
  for (const p of list) {
    assert.ok(p.name && p.version && p.kind && p.description, `${p.id} 清单字段不全`);
    assert.equal(p.dir, p.id, "id 必须与目录名一致");
    assert.ok(["collector", "jd", "reference"].includes(p.kind), `${p.id} kind 非法`);
  }
});

test("plugins: 租户安装列表（qianxin 默认装 tengyun/jixiao，demo 只装通用）", () => {
  const qx = readTenantInstalled("qianxin");
  assert.ok(qx.includes("tengyun") && qx.includes("jixiao") && qx.includes("boss") && qx.includes("onet"));

  const demo = readTenantInstalled("demo");
  assert.ok(demo.includes("git") && demo.includes("onet") && demo.includes("boss"));
  assert.ok(!demo.includes("tengyun"));

  const qxTengyun = pluginsForTenant("qianxin").find((p) => p.id === "tengyun");
  assert.equal(qxTengyun.installed, true);
  assert.equal(qxTengyun.compatible, true);

  const demoTengyun = pluginsForTenant("demo").find((p) => p.id === "tengyun");
  assert.equal(demoTengyun.installed, false);
  assert.equal(demoTengyun.compatible, false);
});
