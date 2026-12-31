import test from "node:test";
import assert from "node:assert/strict";
import { levelOfScore, ensureStandards, dedupeSkills, mergeSkills, findSkillByName, sanitizeStandardized, needsStandardize, splitSkillName, skillNameError } from "../server/standards.js";
import { processScore, skillScore, recalcPerson, bossStats, killBoss, teamStrategy } from "../server/xp.js";

test("standards: 分数化 5 级门槛 20/40/60/80", () => {
  assert.equal(levelOfScore(0), 0);
  assert.equal(levelOfScore(5), 1);
  assert.equal(levelOfScore(20), 2);
  assert.equal(levelOfScore(39.9), 2);
  assert.equal(levelOfScore(40), 3);
  assert.equal(levelOfScore(60), 4);
  assert.equal(levelOfScore(80), 5);
  assert.equal(levelOfScore(100), 5);
});

test("standards: ensureStandards 补 7 类 + 通用 5 级", () => {
  const d = { categories: ["云安全"], levels: [], skills: [] };
  ensureStandards(d);
  assert.equal(d.categories.length, 7);
  assert.ok(d.categories.includes("前端"));
  assert.equal(d.levels.length, 5);
  assert.equal(d.levels[0].min, 1);
  assert.equal(d.levels[4].min, 80);
});

test("standards: dedupeSkills 合并同义词（K8s→Kubernetes、Docker→容器）并改引", () => {
  const d = {
    skills: [
      { id: "SK01", name: "Kubernetes", cat: "云安全", def: "x", src: ["工时系统"] },
      { id: "SK02", name: "K8s", cat: "云安全", def: "y", src: ["Wiki"], aliases: ["k8s"] },
      { id: "SK03", name: "容器", cat: "云安全", def: "核心概念", src: ["Wiki"] },
      { id: "SK04", name: "Docker", cat: "云安全", def: "工具", src: ["工时系统"] },
      { id: "SK05", name: "云安全平台", cat: "云安全", def: "z", src: ["工时系统"] },
    ],
    people: [{ id: "p1", skills: { SK02: { level: 3, ev: [{ t: "Wiki", text: "a" }] }, SK01: { level: 2, ev: [{ t: "工时系统", text: "b" }] } } }],
    roleReqs: { sec: [["SK02", 3], ["SK05", 2]] },
    projects: [{ id: "P1", need: [{ skill: "SK04", min: 2, count: 1 }] }],
  };
  const merged = dedupeSkills(d);
  assert.equal(merged.length, 2);
  assert.ok(!d.skills.some((s) => s.name === "K8s"), "K8s 被合并");
  assert.ok(!d.skills.some((s) => s.name === "Docker"), "Docker 被合并");
  const k8s = d.skills.find((s) => s.name === "Kubernetes");
  assert.ok(k8s.aliases.includes("K8s"));
  assert.equal(d.people[0].skills.SK01.level, 3, "等级取 max");
  assert.ok(d.people[0].skills.SK01.ev.some((e) => e.text === "a"), "证据合并");
  assert.equal(d.people[0].skills.SK02, undefined);
  assert.deepEqual(d.roleReqs.sec[0], ["SK01", 3], "岗位矩阵引用改到规范 id");
  assert.equal(d.projects[0].need[0].skill, "SK03", "项目需求引用改到规范 id");
});

test("standards: sanitizeStandardized 只保留合法 id + 5 条 level；needsStandardize 判占位", () => {
  const ids = new Set(["SK01", "SK02"]);
  const out = sanitizeStandardized(
    {
      skills: [
        { id: "SK01", def: "AI 与大模型应用", aliases: ["AI", "AI", "人工智能"], levels: ["L1", "L2", "L3", "L4", "L5"] },
        { id: "SK02", def: "缺等级", levels: ["L1"] },
        { id: "SK99", def: "未知", levels: ["1", "2", "3", "4", "5"] },
      ],
    },
    ids
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "SK01");
  assert.deepEqual(out[0].aliases, ["AI", "人工智能"]);
  assert.equal(out[0].levels.length, 5);
  assert.ok(needsStandardize({ def: "xx（从 JD 提取，待 COE 补充定义与 L1–L5）", levels: [] }));
  assert.ok(!needsStandardize({ def: "一句话定义", levels: ["a", "b", "c", "d", "e"] }));
});

test("xp: 过程分公式 + 总分开方（过程≤80 + 自评10 + 领导评10）", () => {
  const person = {
    skills: {
      SK01: {
        resumeLevel: 4,
        self: 6,
        leader: 8,
        ev: [{ t: "工时系统", text: "a" }, { t: "工时系统", text: "b" }, { t: "Wiki", text: "c" }, { t: "GitLab", text: "d" }, { t: "Jira", text: "e" }],
      },
    },
  };
  const p = processScore(person, "SK01");
  assert.equal(p, 77.8); // 简历 L4 → 70 起分 + 证据增量 7.75（保留 1 位小数）
  const s = skillScore(person, "SK01");
  assert.equal(s.score, 91.8); // 77.8 + 自评 6 + 领导评 8
  assert.equal(s.level, 5, "91.8 → L5");
  recalcPerson(person);
  assert.equal(person.skills.SK01.score, 91.8);
  assert.equal(person.skills.SK01.level, 5);

  // 简历初评等级直接对应分数段：L4 → 70 → L4
  assert.equal(processScore({ skills: { X: { resumeLevel: 4, ev: [] } } }, "X"), 70);
  assert.equal(skillScore({ skills: { X: { resumeLevel: 4, ev: [] } } }, "X").level, 4);
  // 无简历、无证据 → 0 → 未掌握
  assert.equal(skillScore({ skills: { X: {} } }, "X").level, 0);
});

test("xp: Boss 战（HP=Σ需求×20）+ 结项击杀发经验", () => {
  const d = {
    people: [
      { id: "p1", name: "A", skills: { SK01: { score: 80 }, SK02: { score: 60 } } },
      { id: "p2", name: "B", skills: { SK01: { score: 40 }, SK02: { score: 100 } } },
    ],
    skills: [{ id: "SK01" }, { id: "SK02" }],
    xpEvents: [],
    roleReqs: {},
  };
  const project = {
    id: "P1",
    name: "云安全平台 3.2",
    status: "进行中",
    need: [{ skill: "SK01", min: 3, count: 1 }, { skill: "SK02", min: 2, count: 1 }],
    team: ["p1", "p2"],
  };
  const st = bossStats(d, project);
  assert.equal(st.maxHp, 60 + 40);
  assert.equal(st.team[0].power, (80 / 100) * 60 + (60 / 100) * 40); // 72
  assert.equal(st.teamPower, 72 + 24 + 40);
  assert.ok(st.ratio >= 1);

  const out = killBoss(d, project);
  assert.equal(project.status, "已完成");
  assert.equal(project.boss.hp, 0);
  assert.equal(out.rewards.length, 2);
  assert.ok(project.team && d.people[0].skills.SK01.ev.some((e) => e.t === "项目"), "写入项目证据");
  assert.ok(d.xpEvents.length > 0, "写经验事件");
  // 重复调用幂等
  const again = killBoss(d, project);
  assert.equal(again.rewards.length, 0);
});

test("xp: HRBP teamStrategy 团队战力排行 / 单点风险 / 缺口", () => {
  const d = {
    skills: [{ id: "SK01", name: "云安全" }, { id: "SK02", name: "Go" }],
    roleReqs: { sec: [["SK01", 4]] },
    people: [
      { id: "p1", name: "A", unit: "一队", role: "sec", skills: { SK01: { score: 80 } } },
      { id: "p2", name: "B", unit: "一队", role: "sec", skills: { SK01: { score: 30 } } },
      { id: "p3", name: "C", unit: "二队", role: "sec", skills: { SK02: { score: 90 } } },
    ],
  };
  const out = teamStrategy(d);
  assert.equal(out.teams.length, 2);
  assert.equal(out.teams[0].team, "一队");
  assert.ok(out.risks.some((r) => r.skill === "SK01" && r.holder === "A"), "只有 1 人 ≥60 → 单点风险");
  assert.ok(out.gaps.some((g) => g.skill === "SK01" && g.team === "二队"), "二队缺 SK01 L4");
});


test("standards: findSkillByName 按 name/aliases 命中；dedupeSkills 按别名冲突合并并迁移引用", () => {
  const d = {
    skills: [
      { id: "SK16", name: "Kubernetes", aliases: ["K8s"], cat: "云安全", src: ["Wiki"] },
      { id: "SK46", name: "K8s", cat: "云安全", src: ["JD"] },
    ],
    people: [
      {
        id: "p1",
        skills: {
          SK16: { level: 2, score: 20, ev: [{ t: "Wiki", text: "b" }] },
          SK46: { level: 3, score: 50, ev: [{ t: "JD", text: "a" }] },
        },
      },
    ],
    roleReqs: { sec: [["SK46", 3]] },
    projects: [{ id: "P1", need: [{ skill: "SK46", min: 2, count: 1 }] }],
    xpEvents: [{ skillId: "SK46" }],
  };
  assert.equal(findSkillByName(d.skills, "k8s").id, "SK16", "别名命中");

  const merged = dedupeSkills(d);
  assert.equal(merged.length, 1);
  assert.equal(d.skills.length, 1);
  assert.equal(d.skills[0].id, "SK16");
  assert.ok(d.skills[0].aliases.includes("K8s"));
  assert.equal(d.people[0].skills.SK16.level, 3, "人员技能等级取 max");
  assert.equal(d.people[0].skills.SK16.ev.length, 2, "证据合并");
  assert.equal(d.people[0].skills.SK46, undefined);
  assert.equal(d.roleReqs.sec[0][0], "SK16");
  assert.equal(d.projects[0].need[0].skill, "SK16");
  assert.equal(d.xpEvents[0].skillId, "SK16");

  // 手动 mergeSkills：把 drop 并入 keep
  const d2 = {
    skills: [{ id: "A", name: "微服务" }, { id: "B", name: "微服务架构" }],
    people: [{ id: "p1", skills: { B: { level: 2, ev: [] } } }],
  };
  const dropped = mergeSkills(d2, "A", ["B"]);
  assert.deepEqual(dropped, ["B"]);
  assert.equal(d2.skills.length, 1);
  assert.ok(d2.skills[0].aliases.includes("微服务架构"));
  assert.ok(d2.people[0].skills.A);
});

test("xp: teamStrategy 按组织树聚合（父节点含下级成员、depth、leader）", () => {
  const d = {
    orgs: [
      { id: "ORG1", name: "云安全", parentId: null, leaderId: "p1", order: 1 },
      { id: "ORG2", name: "平台研发组", parentId: "ORG1", leaderId: null, order: 1 },
    ],
    skills: [{ id: "SK1", name: "Go" }],
    roleReqs: {},
    people: [
      { id: "p1", name: "A", orgId: "ORG1", role: "sec", skills: { SK1: { score: 80 } } },
      { id: "p2", name: "B", orgId: "ORG2", role: "sec", skills: { SK1: { score: 40 } } },
    ],
  };
  const out = teamStrategy(d);
  assert.equal(out.teams.length, 2);
  assert.equal(out.teams[0].team, "云安全");
  assert.equal(out.teams[0].depth, 0);
  assert.equal(out.teams[0].members, 2, "父组织含下级成员");
  assert.equal(out.teams[0].leader, "A");
  assert.equal(out.teams[1].team, "平台研发组");
  assert.equal(out.teams[1].depth, 1);
  assert.equal(out.teams[1].members, 1);
});

test("standards: splitSkillName 把括号/斜杠/顿号/与 拼在一起的「技能」拆成单个短技能名", () => {
  assert.deepEqual(splitSkillName("CI/CD与自动化工具（Jenkins/Ansible/Helm/Compose）"), ["CI/CD", "Jenkins", "Ansible", "Helm", "Compose"]);
  assert.deepEqual(splitSkillName("Docker/Kubernetes"), ["Docker", "Kubernetes"]);
  assert.deepEqual(splitSkillName("Python、Vue、Go"), ["Python", "Vue", "Go"]);
  assert.deepEqual(splitSkillName("设计模式、微服务与大型重构"), ["设计模式", "微服务", "大型重构"]);
  assert.deepEqual(splitSkillName("Nginx与网络诊断（postman/tcpdump/wireshark/TCP"), ["Nginx", "网络诊断", "postman", "tcpdump", "wireshark", "TCP"]);
  // 合法缩写 / 单词保留
  assert.deepEqual(splitSkillName("CI/CD"), ["CI/CD"]);
  assert.deepEqual(splitSkillName("TCP/IP"), ["TCP/IP"]);
  assert.deepEqual(splitSkillName("C++"), ["C++"]);
  assert.deepEqual(splitSkillName("Node.js"), ["Node.js"]);
  assert.deepEqual(splitSkillName("Spring Boot"), ["Spring Boot"]);
  // 太长（且拆不出单个技能）丢弃，不截断
  assert.deepEqual(splitSkillName("这一个技能名称实在是太长了已经超过二十个字了吧"), []);
  // 不在白名单里的「大写/大写」也算分隔符（API/SDK 不是 CI/CD 这类固定缩写）
  assert.deepEqual(splitSkillName("多云 API/SDK 对接"), ["多云 API", "SDK 对接"]);
  assert.deepEqual(splitSkillName("OPA/Rego 策略规则开发"), ["OPA", "Rego 策略规则开发"]);
});

test("standards: skillNameError 拒绝括号/斜杠/逗号/顿号/与 拼接的技能名和超长名，放行单个短技能名", () => {
  for (const bad of [
    "Docker/Kubernetes",
    "云原生部署（K8s/Helm）",
    "设计模式、微服务",
    "Jenkins, Ansible",
    "数据库与 SQL 优化",
    "这一个技能名称实在是太长了已经超过二十个字了吧",
    "多云 API/SDK 对接",
  ]) {
    assert.ok(skillNameError(bad), `应拒绝：${bad}`);
  }
  for (const good of ["云安全平台", "CI/CD", "C++", "Node.js", "Spring Boot", "gRPC"]) {
    assert.equal(skillNameError(good), "", `应放行：${good}`);
  }
});
