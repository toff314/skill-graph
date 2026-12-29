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

test("plugins: config 配置项字段合法（要配什么/放哪/怎么配）", () => {
  const types = new Set(["mcp", "file", "env", "cli", "me"]);
  for (const p of listPlugins()) {
    assert.ok(Array.isArray(p.config), `${p.id} 缺 config 数组`);
    for (const c of p.config) {
      assert.ok(c.key && c.label && c.where && c.how, `${p.id}.config 字段不全`);
      assert.ok(types.has(c.type), `${p.id}.config 类型非法：${c.type}`);
      if (c.type === "file") assert.ok(c.path, `${p.id}.config file 需 path`);
      if (c.type === "cli") assert.ok(Array.isArray(c.bins) && c.bins.length, `${p.id}.config cli 需 bins`);
      if (c.type === "me") assert.ok(c.field, `${p.id}.config me 需 field`);
    }
  }
  const jixiao = listPlugins().find((p) => p.id === "jixiao");
  assert.equal(jixiao.config.find((c) => c.key === "auth").type, "file");
  const git = listPlugins().find((p) => p.id === "git");
  assert.ok(git.config.every((c) => c.type === "me"), "git 只需要 me.json 里的 repo/email，不需要 token");
});
