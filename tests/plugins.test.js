import test from "node:test";
import assert from "node:assert/strict";
import { listPlugins, readTenantInstalled, pluginsForTenant } from "../server/plugins.js";

test("plugins: 扫描 plugins/ 清单，字段完整且 id = 目录名", () => {
  const list = listPlugins();
  const ids = list.map((p) => p.id);
  for (const id of ["tengyun", "jixiao", "wiki", "jira", "git", "resume", "boss", "onet"]) {
    assert.ok(ids.includes(id), `缺少插件 ${id}`);
  }
  for (const p of list) {
    assert.ok(p.name && p.version && p.kind && p.description, `${p.id} 清单字段不全`);
    assert.equal(p.dir, p.id, "id 必须与目录名一致");
    assert.ok(["collector", "jd", "reference", "graph"].includes(p.kind), `${p.id} kind 非法`);
  }
});

test("plugins: 租户安装列表（qianxin 清空后未装任何插件；demo 装通用插件）", () => {
  const qx = readTenantInstalled("qianxin");
  assert.deepEqual(qx, []);

  const demo = readTenantInstalled("demo");
  assert.ok(demo.includes("git") && demo.includes("onet") && demo.includes("boss"));
  assert.ok(!demo.includes("tengyun"));

  const qxTengyun = pluginsForTenant("qianxin").find((p) => p.id === "tengyun");
  assert.equal(qxTengyun.installed, false);
  assert.equal(qxTengyun.compatible, true); // 兼容 qianxin，只是尚未安装

  const demoTengyun = pluginsForTenant("demo").find((p) => p.id === "tengyun");
  assert.equal(demoTengyun.installed, false);
  assert.equal(demoTengyun.compatible, false);
});

test("plugins: config 只放租户级全局参数（text/secret）；个人数据不进 config；onet 自带默认目录+install", () => {
  const types = new Set(["text", "secret"]);
  for (const p of listPlugins()) {
    assert.ok(Array.isArray(p.config), `${p.id} 缺 config 数组`);
    for (const c of p.config) {
      assert.ok(c.key && c.label && c.where && c.how, `${p.id}.config 字段不全`);
      assert.ok(types.has(c.type), `${p.id}.config 类型非法：${c.type}`);
    }
  }
  const byId = Object.fromEntries(listPlugins().map((p) => [p.id, p]));
  assert.ok(byId.tengyun.config.some((c) => c.key === "mcpServer"));
  assert.ok(byId.wiki.config.some((c) => c.key === "mcpServer"));
  assert.ok(byId.jixiao.config.some((c) => c.key === "baseUrl"));
  assert.equal(byId.jixiao.config.find((c) => c.key === "auth"), undefined, "个人授权不是全局配置");
  assert.ok(byId.git.config.some((c) => c.key === "baseUrl"), "git 的全局配置只有 GitLab 地址（repo/email 属个人数据）");
  assert.equal(byId.git.config.length, 1, "git 的 repo/email 属个人数据，不是插件配置");
  assert.equal(byId.resume.config.length, 0, "简历属个人数据");
  assert.equal(byId.jira.config.length, 0, "Jira MCP 地址属个人凭据（creds.jiraMcpUrl），不是插件配置");
  assert.equal(byId.onet.config.length, 0, "O*NET 自带默认目录，无需配置");
  assert.ok(byId.onet.install && String(byId.onet.install.command).includes("fetch-onet"), "onet 安装=下载到默认目录");
});
