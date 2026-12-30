import test from "node:test";
import assert from "node:assert/strict";
import { applyDepartmentsToOrgs } from "../server/orgsync.js";

test("orgsync: 工时系统部门路径 → 组织树（拆层级、同级同名去重、保留已有节点）", () => {
  const d = { orgs: [{ id: "ORG1", name: "云安全", parentId: null, leaderId: "p1", order: 1 }] };
  const paths = [
    "产研中心 > 产研BG > 云与大数据安全BU > 数据安全事业部",
    "产研中心 > 产研BG > 云与大数据安全BU > 数据安全事业部 > 产品组",
    "产研中心 > 产研BG > 天眼事业部",
  ];
  const added = applyDepartmentsToOrgs(d, paths);
  assert.equal(added, 6);
  assert.equal(d.orgs.length, 7);
  const byName = (n, parentName) => {
    const parent = d.orgs.find((o) => o.name === parentName);
    return d.orgs.find((o) => o.name === n && (o.parentId || null) === (parent ? parent.id : null));
  };
  assert.ok(byName("产研中心", null));
  assert.ok(byName("产研BG", "产研中心"));
  assert.ok(byName("数据安全事业部", "云与大数据安全BU"));
  assert.ok(byName("产品组", "数据安全事业部"));
  assert.ok(byName("天眼事业部", "产研BG"));
  assert.equal(d.orgs.find((o) => o.id === "ORG1").leaderId, "p1", "已有节点不动");

  // 再同步一次（含重复路径）→ 不新增
  assert.equal(applyDepartmentsToOrgs(d, paths), 0);
  assert.equal(d.orgs.length, 7);
});
