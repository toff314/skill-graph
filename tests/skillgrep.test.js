process.env.SKILLGRAPH_SGREP_DISABLED = "1"; // 走本地降级相似度

import test from "node:test";
import assert from "node:assert/strict";
import { findSimilarSkill } from "../server/skillgrep.js";

test("skillgrep: 创建前相似技能检索（sgrep 禁用时降级本地相似）", () => {
  const d = {
    skills: [
      { id: "SK16", name: "Kubernetes", aliases: ["K8s"] },
      { id: "SK38", name: "微服务" },
      { id: "SK30", name: "Rust" },
    ],
  };
  const hit = findSimilarSkill(d, "Kubernetes集群");
  assert.ok(hit && hit.skill.id === "SK16", "包含关系 → 命中 Kubernetes");
  assert.equal(hit.how, "sgrep");
  assert.equal(findSimilarSkill(d, "量子计算"), null, "无关词 → 不命中");
});
