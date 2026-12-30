import test from "node:test";
import assert from "node:assert/strict";
import { ruleSuggest, normalizeSuggestions } from "../server/ai.js";
import { extractJdSkillsByRule, sanitizeJdSkills, buildJdSkillsPrompt } from "../server/jd.js";

test("ai: ruleSuggest 用词典技能名 / 别名命中（不再依赖 demo 旧 id）", () => {
  const skills = [
    { id: "SK03", name: "云安全平台", aliases: ["云安全态势管理"] },
    { id: "SK09", name: "Go", aliases: ["Golang"] },
    { id: "SK18", name: "PHP" },
  ];
  const out = ruleSuggest({ name: "云安全平台 3.2 项目", description: "用 Go 开发云安全态势管理平台" }, skills);
  assert.ok(out.some((x) => x.skill === "SK03"));
  assert.ok(out.some((x) => x.skill === "SK09"));
  assert.ok(!out.some((x) => x.skill === "SK18"));
});

test("ai: normalizeSuggestions 兼容 LLM 返回技能名称（name → id）", () => {
  const skills = [{ id: "SK03", name: "云安全平台" }];
  const out = normalizeSuggestions({ suggestions: [{ skill: "云安全平台", min: 3, count: 1, reason: "x" }] }, skills);
  assert.equal(out.length, 1);
  assert.equal(out[0].skill, "SK03");
});

test("jd: 每条 JD 拆技能（规则关键词 + 固定 JSON 校验）", () => {
  const job = { title: "安全架构师", skills: ["云安全平台"], description: "负责云安全、Kubernetes 与 Go 平台建设" };
  const rules = extractJdSkillsByRule(job);
  assert.ok(rules.includes("云安全平台"));
  assert.ok(rules.includes("云安全"));
  assert.ok(rules.includes("Kubernetes"));

  const p = buildJdSkillsPrompt([job]);
  assert.ok(p.includes('"jobs":[{"jobId"'));

  const out = sanitizeJdSkills(
    { jobs: [{ jobId: "j1", skills: ["云安全平台", "Go", "云安全平台"] }, { jobId: "nope", skills: ["x"] }] },
    new Set(["j1"])
  );
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].skills, ["云安全平台", "Go"]);
});
