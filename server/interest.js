import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(__dirname, "data", "interest.json");

export function loadInterest() {
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
}

/** 根据 30 题答案算 RIASEC 分数（0–100）与 top3 代码 */
export function scoreInterest(answers, interest = loadInterest()) {
  const sums = {};
  const counts = {};
  for (const q of interest.questions) {
    const a = Number(answers[q.id]);
    if (!a) continue;
    sums[q.dim] = (sums[q.dim] || 0) + a;
    counts[q.dim] = (counts[q.dim] || 0) + 1;
  }
  const scores = {};
  for (const d of interest.dims) {
    const c = counts[d.code] || 0;
    scores[d.code] = c ? Math.round(((sums[d.code] - c) / (4 * c)) * 100) : 0;
  }
  const code = Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k)
    .join("");
  return { scores, code };
}
