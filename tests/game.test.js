import test from "node:test";
import assert from "node:assert/strict";
import { playerLevel, achievements, quests, leaderboard } from "../server/game.js";

test("game: playerLevel XP 每 100 升 1 级 + 称号", () => {
  const lv = playerLevel({ skills: { A: { score: 70 }, B: { score: 50 } } });
  assert.equal(lv.xp, 120);
  assert.equal(lv.level, 2);
  assert.equal(lv.progress, 20);
  assert.equal(lv.title, "见习冒险者");
  assert.equal(playerLevel({ skills: {} }).level, 1);
});

test("game: achievements 按数据解锁", () => {
  const d = { projects: [{ id: "P1", status: "已完成", team: ["p1"] }] };
  const p = {
    id: "p1",
    resume: { mode: "llm" },
    tengyun: {},
    skills: { A: { level: 5, score: 90, self: 5, leader: 6, ev: [{ t: "Wiki" }, { t: "Wiki" }, { t: "Wiki" }] } },
  };
  const a = achievements(d, p);
  assert.ok(a.list.find((x) => x.id === "master").unlocked);
  assert.ok(a.list.find((x) => x.id === "boss").unlocked);
  assert.ok(a.list.find((x) => x.id === "writer").unlocked);
  assert.ok(a.list.find((x) => x.id === "collect").unlocked);
  assert.ok(!a.list.find((x) => x.id === "explorer").unlocked, "1 个技能 < 5");
  assert.equal(a.total, a.list.length);
});

test("game: quests 进度 + leaderboard 排序", () => {
  const d = {
    people: [
      { id: "p1", name: "A", skills: { X: { score: 90 } } },
      { id: "p2", name: "B", skills: { X: { score: 30 } } },
    ],
    projects: [],
  };
  const q = quests(d, d.people[0]);
  assert.equal(q.find((x) => x.id === "self").current, 0);
  const lb = leaderboard(d);
  assert.equal(lb[0].name, "A");
  assert.equal(lb[0].rank, 1);
  assert.equal(lb[1].rank, 2);
});
