import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildResumePrompt, sanitizeResumeLlm, analyzeResumeWithLlm } from "../server/resume.js";

test("resume AI: prompt 由独立 skill 文件（skills/resume-review/SKILL.md）渲染，占位符全部替换", () => {
  const raw = fs.readFileSync(new URL("../skills/resume-review/SKILL.md", import.meta.url), "utf8");
  assert.ok(raw.startsWith("---\nname: resume-review\n"), "skill 文件带 frontmatter 且 name=resume-review");
  const p = buildResumePrompt("简历正文XYZ", { skills: [], gradeT: "" });
  assert.ok(!p.includes("{{"), "模板占位符应全部替换");
  assert.ok(p.includes("简历正文XYZ"), "简历原文应注入");
  assert.ok(!p.includes("name: resume-review"), "frontmatter 不应进入提示词");
});

test("resume AI: prompt 声明固定 JSON 结构（summary + skills + highlights）并带上职级/定级硬要求", () => {
  const p = buildResumePrompt("简历正文", { skills: [{ id: "SEC01", name: "云安全架构" }], gradeT: "T7" });
  assert.ok(p.includes('"summary"'));
  assert.ok(p.includes('"skills":[{"name":"技能名","level":1,"evidence":"简历原文依据'));
  assert.ok(p.includes('"highlights":{"positions"'));
  assert.ok(p.includes("获奖"));
  assert.ok(p.includes("精通") && p.includes("至少 L3-L4"), "定级硬要求（精通/Owner 不能压到 L1-L2）");
  assert.ok(p.includes("T7"));
  assert.ok(p.includes("云安全架构"));
});

test("resume AI: sanitize 校验固定结构（去重、等级收敛 1-5、空名丢弃）", () => {
  const out = sanitizeResumeLlm({
    skills: [
      { name: "云安全架构", level: 4, evidence: "主导 云安全平台 架构" },
      { name: "云安全架构", level: 5, evidence: "重复" },
      { name: "Go", level: 9, evidence: "x" },
      { name: "   ", level: 3 },
      "bad",
    ],
  });
  assert.equal(out.length, 2);
  assert.equal(out[0].level, 4);
  assert.equal(out[1].level, 5, "越界等级收敛到 1-5");
  assert.equal(sanitizeResumeLlm({ nope: 1 }).length, 0);
});

test("resume AI: sanitize 把「CI/CD与自动化工具（Jenkins/...）」这类拼接/超长技能名拆成单个短技能", () => {
  const out = sanitizeResumeLlm({
    skills: [
      { name: "CI/CD与自动化工具（Jenkins/Ansible/Helm/Compose）", level: 3, evidence: "熟悉Jenkins、Ansible、Helm等CI/CD工具" },
      { name: "Docker/Kubernetes", level: 4, evidence: "熟悉Docker、Kubernetes" },
      { name: "云原生安全框架（Trivy/Custdion/Falco/NeuVector/Policy）", level: 2, evidence: "..." },
    ],
  });
  const names = out.map((s) => s.name);
  for (const want of ["CI/CD", "Jenkins", "Ansible", "Helm", "Compose", "Docker", "Kubernetes", "Trivy", "Falco"]) {
    assert.ok(names.includes(want), `应拆出：${want}`);
  }
  assert.ok(names.every((n) => !/[（）()、，,]/.test(n)), `技能名不应带括号/顿号/逗号：${names.join("|")}`);
  assert.ok(names.every((n) => n === "CI/CD" || !n.includes("/")), `除 CI/CD 这类固定缩写外不应带斜杠：${names.join("|")}`);
  assert.ok(names.every((n) => n.length <= 20), "技能名 ≤ 20 字");
  assert.equal(names.length, new Set(names.map((n) => n.toLowerCase())).size, "拆分后去重");
  const jenkins = out.find((s) => s.name === "Jenkins");
  assert.equal(jenkins.level, 3, "拆分出的技能继承原等级/证据");
  assert.equal(jenkins.evidence, "熟悉Jenkins、Ansible、Helm等CI/CD工具");
});

test("resume AI: 调 LLM 解析固定结构；LLM 失败降级规则", async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        content: [{ type: "text", text: '{"skills":[{"name":"云安全架构","level":4,"evidence":"主导架构"}]}' }],
      }),
    });
    const out = await analyzeResumeWithLlm("简历正文", {
      skills: [],
      llm: { baseUrl: "https://x.example", apiKey: "k", model: "m" },
    });
    assert.equal(out.mode, "llm");
    assert.equal(out.model, "m");
    assert.deepEqual(out.skills, [{ name: "云安全架构", level: 4, evidence: "主导架构" }]);

    globalThis.fetch = async () => {
      throw new Error("network down");
    };
    const bad = await analyzeResumeWithLlm("熟悉 Kubernetes 与 Go 开发", {
      skills: [],
      llm: { baseUrl: "https://x.example", apiKey: "k", model: "m" },
    });
    assert.equal(bad.mode, "rule");
    assert.ok(bad.skills.length > 0);
    assert.ok(bad.skills.some((s) => s.name === "Kubernetes"));
  } finally {
    globalThis.fetch = origFetch;
  }
});
