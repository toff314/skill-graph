import test from "node:test";
import assert from "node:assert/strict";
import { buildCollectedPrompt, sanitizeCollectedAnalysis, applyCollectedAnalysis, collectGitlab, gitlabApiBase } from "../server/collect.js";
import { processScore } from "../server/xp.js";

test("collect AI: prompt 带四类采集数据，要求固定 JSON", () => {
  const p = buildCollectedPrompt(
    {
      tengyun: { worklogs: [{ date: "2026-12-01", hours: 8, projectName: "云安全平台", content: "实现资产台账接口" }], projects: [{ name: "云安全平台" }] },
      wiki: { pages: [{ title: "云安全平台 3.2.0 提测记录", content: "..." }] },
      gitlab: { pushes: 92, projects: [{ name: "cloudsec", count: 65 }], commits: ["feat(assets): 资产台账"] },
      jira: { total: 27, issues: [{ key: "SECPROD-3935", summary: "资产中心华为云防火墙资产" }] },
    },
    { skills: [{ id: "SK03", name: "云安全平台" }] }
  );
  assert.ok(p.includes('"skills"'));
  assert.ok(p.includes("SECPROD-3935"));
  assert.ok(p.includes("云安全平台 3.2.0 提测记录"));
  assert.ok(p.includes("SK03 | 云安全平台"));
  assert.ok(p.includes("详细证据") || p.includes("evidence"));
});

test("collect AI: sanitize 校验 + applyCollectedAnalysis 写详细证据与 collectLevel（进过程分基准）", () => {
  const out = sanitizeCollectedAnalysis({
    skills: [
      { id: "SK03", level: 4, evidence: [{ t: "工时系统", text: "工时 480h 云安全运营中心" }, { t: "Wiki", text: "《云安全平台 3.2.0 提测记录》" }] },
      { id: "SK03", level: 5, evidence: [] },
    ],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].level, 4);
  assert.equal(out[0].evidence.length, 2);

  const d = { skills: [{ id: "SK03", name: "云安全平台" }] };
  const person = { skills: {} };
  const r = applyCollectedAnalysis(d, person, { skills: out });
  assert.equal(r.added, 2);
  assert.equal(person.skills.SK03.collectLevel, 4);
  assert.equal(person.skills.SK03.ev.length, 2);
  assert.equal(processScore(person, "SK03"), 73.3, "采集等级 L4 → 基准 70 + 证据增量 3.25");
});

test("collect GitLab: 地址取插件配置 baseUrl（自动补 /api/v4），未配置时明确报错", async () => {
  assert.equal(gitlabApiBase("https://git.example.com"), "https://git.example.com/api/v4");
  assert.equal(gitlabApiBase("https://git.example.com/"), "https://git.example.com/api/v4");
  assert.equal(gitlabApiBase("https://git.example.com/api/v4/"), "https://git.example.com/api/v4");
  assert.equal(gitlabApiBase(""), "");
  const saved = process.env.GITLAB_BASE_URL;
  delete process.env.GITLAB_BASE_URL;
  try {
    await assert.rejects(() => collectGitlab("tok", ""), /未配置 GitLab 地址/);
  } finally {
    if (saved !== undefined) process.env.GITLAB_BASE_URL = saved;
  }
});

test("collect GitLab: 按配置的 baseUrl 调 /user 与 /users/:id/events，统计 push 与项目", async () => {
  const origFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      if (String(url).endsWith("/user")) return { ok: true, json: async () => ({ id: 7, username: "zhang" }) };
      return {
        ok: true,
        json: async () => [{ action_name: "pushed to", target_title: "cloudsec", push_data: { commit_title: "feat: x" } }],
      };
    };
    const out = await collectGitlab("tok", "https://git.example.com");
    assert.equal(urls[0], "https://git.example.com/api/v4/user");
    assert.ok(urls[1].startsWith("https://git.example.com/api/v4/users/7/events"));
    assert.equal(out.user, "zhang");
    assert.equal(out.pushes, 1);
    assert.deepEqual(out.projects, [{ name: "cloudsec", count: 1 }]);
  } finally {
    globalThis.fetch = origFetch;
  }
});
