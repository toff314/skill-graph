import test from "node:test";
import assert from "node:assert/strict";
import { onetStats, onetOccupation, onetSearch, onetInterestCode, onetMatchElements, onetRef, parseCsv } from "../server/onet.js";

test("onet: 离线库加载 + 统计（31.1）", () => {
  const s = onetStats();
  assert.ok(s.occupations > 900, "occupations 应 > 900");
  assert.ok(s.skills > 500, "skills 应有数据");
  assert.ok(s.interests > 500, "interests 应有数据");
});

test("onet: 按 SOC 取职业详情（15-1212 信息安全分析师）", () => {
  const occ = onetOccupation("15-1212.00");
  assert.ok(occ);
  assert.equal(occ.title, "Information Security Analysts");
  assert.ok(occ.skills.length > 0);
  assert.ok(occ.knowledge.length > 0);
  assert.ok(occ.tech.length > 0);
  assert.ok(occ.tasks.length > 0);
  assert.ok(occ.interests.I > 0);
});

test("onet: 关键词搜索 + 官方 RIASEC 兴趣码", () => {
  const hits = onetSearch("security analysts");
  assert.ok(hits.some((h) => h.code === "15-1212.00"));
  const code = onetInterestCode("15-1212.00");
  assert.equal(code.code.length, 3);
  assert.ok(code.scores.I > 0 && code.scores.C > 0);
});

test("onet: 要素匹配 + 生成 refs 条目", () => {
  const m = onetMatchElements("15-1212.00", ["Critical Thinking", "Computers"]);
  assert.ok(m.skills.includes("Critical Thinking"));
  assert.ok(m.knowledge.some((k) => /Computer/i.test(k)) || m.knowledge.length === 0);
  const ref = onetRef("15-1212.00", { skills: m.skills, knowledge: m.knowledge });
  assert.equal(ref.t, "O*NET");
  assert.ok(ref.text.includes("15-1212.00"));
  assert.ok(ref.url.includes("15-1212.00"));
});

test("onet: CSV 解析支持引号与逗号", () => {
  const rows = parseCsv('a,b\n1,"x, y"\n2,"he said ""hi"""\n');
  assert.deepEqual(rows, [["a", "b"], ["1", "x, y"], ["2", 'he said "hi"']]);
});
