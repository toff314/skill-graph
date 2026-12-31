import test from "node:test";
import assert from "node:assert/strict";
import { buildCollectedPrompt, sanitizeCollectedAnalysis, applyCollectedAnalysis, applyCollected, collectGitlab, gitlabApiBase, collectJixiao, collectJixiaoViaBrowser, jixiaoApiBase } from "../server/collect.js";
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

test("collect 绩效：baseUrl 取插件配置，按考核期 → 我的考核 → 指标 → 上级 → 团队顺序拉取", async () => {
  assert.equal(jixiaoApiBase(" https://jixiao.example.com/ "), "https://jixiao.example.com");
  const origFetch = globalThis.fetch;
  const urls = [];
  const headersSeen = [];
  try {
    globalThis.fetch = async (url, opts = {}) => {
      urls.push(String(url));
      headersSeen.push(opts.headers || {});
      const u = String(url);
      let data = null;
      if (u.includes("/person/my-review-periods")) data = [{ id: 83, name: "2026年度Q4绩效考核", status: "Ongoing" }];
      else if (u.includes("/person/my-review-participant"))
        data = {
          name: "张三",
          email: "z@x.com",
          sold: {
            encodeId: "rid1",
            encodeSuperiorId: "sid1",
            superiorName: "李四",
            superiorMail: "l@x.com",
            unitFullName: "平台研发组",
            status: "SelfReview",
            statusLabel: "自评中",
          },
        };
      else if (u.includes("/person/my-solid-participant-detail"))
        data = {
          workResult: [{ title: "CSPM 3.2 开发", content: "负责资产台账", proportion: 30 }],
          processManagement: [{ title: "日常管理", content: "晨会", proportion: 10 }],
        };
      else if (u.includes("/person/my-super-indicator")) data = { staff: { name: "李四", mail: "l@x.com" }, superIndicators: [{ title: "按时交付", content: "" }] };
      else if (u.includes("/person/my-team-member")) data = { total: 5, items: [] };
      return { ok: true, json: async () => ({ code: "0", message: "success", data }) };
    };
    const out = await collectJixiao("tok", "https://jixiao.example.com/");
    assert.equal(urls[0], "https://jixiao.example.com/api/performance/person/my-review-periods?status=MakingIndicators,Ongoing");
    assert.equal(urls[1], "https://jixiao.example.com/api/performance/person/my-review-participant?period=83");
    assert.ok(urls[2].includes("/api/performance/person/my-solid-participant-detail?reviewId=rid1"));
    assert.ok(urls[3].includes("/api/performance/person/my-super-indicator?period=83&superId=sid1"));
    assert.ok(urls[4].includes("/api/performance/person/my-team-member?period=83&page=1&limit=20"));
    assert.equal(headersSeen[0].authorization, "tok");
    assert.equal(out.period, 83);
    assert.equal(out.periodName, "2026年度Q4绩效考核");
    assert.equal(out.unit, "平台研发组");
    assert.equal(out.myIndicators.length, 2);
    assert.equal(out.superior.name, "李四");
    assert.equal(out.superiorIndicators.length, 1);
    assert.equal(out.teamTotal, 5);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("collect 绩效：未配置 baseUrl 时报明确错误；业务码非 0 也报错", async () => {
  await assert.rejects(() => collectJixiao("tok", ""), /未配置绩效系统地址/);
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ code: "500", message: "token 失效" }) });
    await assert.rejects(() => collectJixiao("tok", "https://jixiao.example.com"), /绩效系统返回错误：token 失效/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("collect 绩效：applyCollected 写 person.jixiao 摘要 + 绩效证据；prompt 带【绩效】", () => {
  const d = { skills: [{ id: "SK03", name: "CSPM" }] };
  const person = { skills: {} };
  const out = applyCollected(d, person, {
    jixiao: {
      period: 83,
      periodName: "2026年度Q4绩效考核",
      status: "SelfReview",
      unit: "平台研发组",
      superior: { name: "李四" },
      myIndicators: [{ title: "CSPM 3.2 开发", content: "负责资产台账", proportion: 30 }],
      superiorIndicators: [{ title: "按时交付" }],
      teamTotal: 5,
    },
  });
  assert.equal(out.jixiao.period, 83);
  assert.equal(out.jixiao.indicators, 1);
  assert.equal(out.jixiao.matched, 1);
  assert.equal(person.jixiao.superior, "李四");
  assert.equal(person.jixiao.teamTotal, 5);
  assert.equal(person.jixiao.myIndicators.length, 1, "完整指标（含内容）存进 person.jixiao 供绩效闭环页用");
  assert.equal(person.jixiao.myIndicators[0].content, "负责资产台账");
  assert.equal(person.jixiao.myIndicators[0].proportion, 30);
  assert.equal(person.jixiao.superiorIndicators[0].title, "按时交付");
  assert.ok((person.skills.SK03.ev || []).some((e) => e.t === "绩效"));
  const p = buildCollectedPrompt({ jixiao: { periodName: "2026年度Q4绩效考核", myIndicators: [{ title: "CSPM 3.2 开发", content: "负责资产台账" }] } });
  assert.ok(p.includes("【绩效】"));
  assert.ok(p.includes("CSPM 3.2 开发"));
});

test("collect 绩效：collectJixiaoViaBrowser 走可信浏览器（CDP evaluate 页面内 fetch），结果与直连一致；出错也关浏览器", async () => {
  const urls = [];
  let closed = false;
  const openPage = async (url) => {
    assert.equal(url, "https://jixiao.example.com/");
    return {
      evaluate: async (expr) => {
        const m = expr.match(/fetch\("([^"]+)"/);
        const u = m ? m[1] : "";
        urls.push(u);
        let data = null;
        if (u.includes("/person/my-review-periods")) data = [{ id: 83, name: "2026年度Q4绩效考核", status: "Ongoing" }];
        else if (u.includes("/person/my-review-participant"))
          data = {
            name: "张三",
            sold: { encodeId: "rid1", encodeSuperiorId: "sid1", superiorName: "李四", unitFullName: "平台研发组", status: "SelfReview", statusLabel: "自评中" },
          };
        else if (u.includes("/person/my-solid-participant-detail"))
          data = { workResult: [{ title: "CSPM 3.2 开发", content: "负责资产台账", proportion: 30 }], processManagement: [] };
        else if (u.includes("/person/my-super-indicator")) data = { staff: { name: "李四" }, superIndicators: [{ title: "按时交付", content: "" }] };
        else if (u.includes("/person/my-team-member")) data = { total: 5, items: [] };
        return JSON.stringify({ status: 200, text: JSON.stringify({ code: "0", data }) });
      },
      close: () => {
        closed = true;
      },
    };
  };
  const out = await collectJixiaoViaBrowser("tok", "https://jixiao.example.com/", { openPage });
  assert.equal(urls[0], "https://jixiao.example.com/api/performance/person/my-review-periods?status=MakingIndicators,Ongoing");
  assert.equal(out.period, 83);
  assert.equal(out.periodName, "2026年度Q4绩效考核");
  assert.equal(out.myIndicators.length, 1);
  assert.equal(out.myIndicators[0].content, "负责资产台账");
  assert.equal(out.superiorIndicators.length, 1);
  assert.equal(out.teamTotal, 5);
  assert.equal(closed, true, "用完关掉浏览器");

  let closed2 = false;
  await assert.rejects(
    () =>
      collectJixiaoViaBrowser("tok", "https://jixiao.example.com/", {
        openPage: async () => ({ evaluate: async () => JSON.stringify({ status: 401, text: "unauthorized" }), close: () => (closed2 = true) }),
      }),
    /HTTP 401/
  );
  assert.equal(closed2, true, "失败也要关浏览器");
});
