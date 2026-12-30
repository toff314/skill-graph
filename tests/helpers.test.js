import test from "node:test";
import assert from "node:assert/strict";
import { orgTreeOptions } from "../src/helpers.js";

test("orgTreeOptions: 组织按树序先序展开，子级带缩进（不平铺）", () => {
  const orgs = [
    { id: "A", name: "产研中心", parentId: null, order: 1 },
    { id: "C", name: "交付中心", parentId: null, order: 2 },
    { id: "B", name: "云安全BU", parentId: "A", order: 1 },
    { id: "D", name: "项目管理部", parentId: "C", order: 1 },
    { id: "E", name: "项目运营组", parentId: "D", order: 1 },
  ];
  const out = orgTreeOptions(orgs);
  assert.deepEqual(
    out.map((o) => [o.id, o.depth]),
    [["A", 0], ["B", 1], ["C", 0], ["D", 1], ["E", 2]]
  );
  assert.equal(out[0].label, "产研中心");
  assert.equal(out[1].label, "　云安全BU");
  assert.equal(out[4].label, "　　项目运营组");
});

test("orgTreeOptions: 父节点不存在的组织兜底展示（depth 0）", () => {
  const out = orgTreeOptions([{ id: "X", name: "孤儿组织", parentId: "NOPE" }]);
  assert.deepEqual(out.map((o) => [o.id, o.depth]), [["X", 0]]);
});
