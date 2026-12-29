import test from "node:test";
import assert from "node:assert/strict";
import { matchPerson, rankCandidates, computeGaps, autoPick, levelOf } from "../server/matching.js";

const people = [
  { id: "p1", name: "甲", load: 60, skills: { A: { level: 3 }, B: { level: 1 } } },
  { id: "p2", name: "乙", load: 95, skills: { A: { level: 3 } } },
  { id: "p3", name: "丙", load: 50, skills: { B: { level: 2 } } },
];

test("levelOf returns 0 for missing skill", () => {
  assert.equal(levelOf(people[0], "Z"), 0);
  assert.equal(levelOf(people[0], "A"), 3);
});

test("matchPerson: full match 100, partial match proportional", () => {
  const r = matchPerson(people[0], [{ skill: "A", min: 3, count: 1 }]);
  assert.equal(r.match, 100);
  assert.equal(r.penalty, 0);
  const part = matchPerson(people[0], [{ skill: "A", min: 3, count: 1 }, { skill: "B", min: 2, count: 1 }]);
  // A: 1.0, B: 1/2 => (1+0.5)/2 = 75
  assert.equal(part.match, 75);
});

test("matchPerson applies load penalty over 80", () => {
  const r = matchPerson(people[1], [{ skill: "A", min: 3, count: 1 }]);
  assert.equal(r.match, 100);
  assert.equal(r.penalty, 8);
  assert.equal(r.score, 92);
});

test("rankCandidates sorts by score then load", () => {
  const ranked = rankCandidates(people, [{ skill: "A", min: 3, count: 1 }]);
  assert.equal(ranked[0].id, "p1");
  assert.equal(ranked[1].id, "p2");
});

test("computeGaps reports missing headcount", () => {
  const gaps = computeGaps([{ skill: "A", min: 3, count: 2 }], [people[0]]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].have, 1);
  assert.equal(gaps[0].missing, 1);
});

test("autoPick fills gaps by lowest load, keeps existing selection", () => {
  const picked = autoPick(people, [{ skill: "A", min: 3, count: 2 }], []);
  assert.deepEqual(picked.sort(), ["p1", "p2"]);
  const withExisting = autoPick(people, [{ skill: "A", min: 3, count: 1 }], ["p2"]);
  assert.deepEqual(withExisting, ["p2"]);
});
