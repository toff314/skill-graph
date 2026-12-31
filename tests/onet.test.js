import test from "node:test";
import assert from "node:assert/strict";
import {
  onetStats, onetOccupation, onetSearch, onetInterestCode, onetMatchElements, onetRef, parseCsv,
  ROLE_SOC, ZH_ELEMENT, elementLevel, onetTotals, roleBaseline, applyBaseline, ruleAnchorCandidates,
} from "../server/onet.js";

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

test("AC-002 onet: ROLE_SOC 六个岗位的 SOC 都能取到职业，中文词表是 5 条", () => {
  assert.deepEqual(Object.keys(ROLE_SOC).sort(), ["backend", "frontend", "ops", "pm", "qa", "sec"]);
  for (const [rid, soc] of Object.entries(ROLE_SOC)) {
    const occ = onetOccupation(soc);
    assert.ok(occ && occ.title.length > 0, `${rid} ${soc} 应能取到 O*NET 职业`);
  }
  assert.equal(Object.keys(ZH_ELEMENT).length, 5);
});

test("AC-002 onet: elementLevel 把 Level(0–7) 换算成 L1–L5 并截断", () => {
  assert.equal(elementLevel(0), 1);
  assert.equal(elementLevel(4.12), 3);
  assert.equal(elementLevel(3.88), 3);
  assert.equal(elementLevel(6.23), 4);
  assert.equal(elementLevel(7), 5);
});

test("AC-002 onet: onetTotals 返回各表要素条数（31.1 实算）", () => {
  assert.deepEqual(onetTotals(), { occupations: 1016, skills: 31850, knowledge: 30030, tech: 31821, tasks: 18838 });
});

const mini = (aligns, reqs) => ({
  skills: [
    { id: "SK44", name: "Kubernetes", aliases: [] },
    { id: "SK37", name: "需求分析", aliases: [] },
  ],
  roleReqs: { backend: reqs },
  onetAlign: aligns,
});

test("AC-002 onet: roleBaseline 产出 items 与 diffs（add / raise / keep / 未对齐 null）", () => {
  const d = mini(
    [
      { skillId: "SK44", soc: "15-1252.00", element: "Kubernetes", kind: "tech" },
      { skillId: "SK37", soc: "15-1252.00", element: "Systems Analysis", kind: "skill" },
    ],
    [["SK37", 1]]
  );
  const b = roleBaseline("backend", d);
  assert.equal(b.soc.code, "15-1252.00");
  const k8s = b.items.find((x) => x.element === "Kubernetes" && x.skillId === "SK44");
  assert.equal(k8s.baseline, 2);
  assert.equal(k8s.action, "add");
  assert.equal(k8s.ours, -1);
  const sa = b.items.find((x) => x.element === "Systems Analysis");
  assert.equal(sa.action, "raise");
  assert.equal(sa.baseline, 3);
  assert.ok(b.items.some((x) => x.skillId === null && x.action === null));
  assert.ok(b.diffs.every((x) => x.action === "add" || x.action === "raise"));
  const keep = roleBaseline("backend", mini([{ skillId: "SK44", soc: "15-1252.00", element: "Kubernetes", kind: "tech" }], [["SK44", 2]]));
  assert.equal(keep.items.find((x) => x.element === "Kubernetes").action, "keep");
  assert.equal(roleBaseline("nope", d), null);
});

test("onet: tech 基线只认 In Demand（Hot 但非 In Demand 不进基线）", () => {
  // Docker 在 15-1212.00 是 Hot=Y、In Demand=N → 不进基线
  const sec = roleBaseline("sec", mini([{ skillId: "SK44", soc: "15-1212.00", element: "Docker", kind: "tech" }], []));
  assert.ok(!sec.items.some((x) => x.element === "Docker"));
  // Postman 在 15-1253.00 是 In Demand=Y、Hot=N → 进基线 L1
  const d = { ...mini([{ skillId: "SK59", soc: "15-1253.00", element: "Postman", kind: "tech" }], []), roleReqs: { qa: [] } };
  const pm = roleBaseline("qa", d).items.find((x) => x.element === "Postman");
  assert.equal(pm.baseline, 1);
  assert.equal(pm.action, "add");
});

test("AC-004 onet: applyBaseline 只升不降", () => {
  const diffs = [
    { skillId: "SK44", skill: "Kubernetes", baseline: 2 },
    { skillId: "SK37", skill: "需求分析", baseline: 3 },
  ];
  const same = applyBaseline([["SK37", 3], ["SK44", 2]], diffs, ["SK44", "SK37"]);
  assert.equal(same.added.length, 0);
  assert.equal(same.raised.length, 0);
  assert.equal(same.skipped, 2);
  const up = applyBaseline([["SK37", 1]], diffs, ["SK37", "SK44"]);
  assert.ok(up.raised.some((x) => x.skillId === "SK37" && x.from === 1 && x.to === 3));
  assert.ok(up.added.some((x) => x.skillId === "SK44" && x.from === 0 && x.to === 2));
  assert.deepEqual(up.reqs.find(([sid]) => sid === "SK37"), ["SK37", 3]);
});

test("AC-003 onet: ruleAnchorCandidates 同名命中技术栈（MySQL / Kubernetes / Go）", () => {
  const skills = [
    { id: "SK44", name: "Kubernetes", aliases: [] },
    { id: "SK05", name: "MySQL", aliases: [] },
    { id: "SK03", name: "Golang", aliases: ["Go"] },
  ];
  const cs = ruleAnchorCandidates(skills);
  const k8s = cs.find((c) => c.skillId === "SK44" && c.soc === "15-1252.00");
  assert.ok(k8s && k8s.kind === "tech" && k8s.hot === true && k8s.demand === true);
  assert.ok(cs.some((c) => c.skillId === "SK05" && c.soc === "15-1252.00" && c.element === "MySQL"));
  assert.ok(cs.some((c) => c.skillId === "SK03" && c.element === "Go"));
  const keys = cs.map((c) => [c.skillId, c.soc, c.element, c.kind].join("|"));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(cs.every((c) => c.source === "rule" && c.title.length > 0));
});
