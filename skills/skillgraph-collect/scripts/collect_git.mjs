#!/usr/bin/env node
/**
 * 采集本地 git 提交统计（供 SkillGraph 技能证据使用）。
 * 用法：node collect_git.mjs --repo <path> [--since 2026-01-01] [--author <email>] [--out git.json]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const repo = arg("repo", process.cwd());
let author = arg("author", "");
if (!author) {
  try {
    author = execFileSync("git", ["config", "user.email"], { cwd: repo, encoding: "utf8" }).trim();
  } catch {}
}
const since = arg("since", `${new Date().getFullYear()}-01-01`);
const out = arg("out", "");
const maxBuffer = 64 * 1024 * 1024;

const log = execFileSync("git", ["log", `--author=${author}`, `--since=${since}`, "--date=format:%Y-%m", "--pretty=format:%ad\t%s"], {
  cwd: repo,
  encoding: "utf8",
  maxBuffer,
});
const lines = log.split("\n").filter(Boolean);
const byMonth = {};
const byType = {};
for (const line of lines) {
  const [month, subject = ""] = line.split("\t");
  byMonth[month] = (byMonth[month] || 0) + 1;
  const m = /^(\w+)(?:\(|:|!)/.exec(subject.trim());
  const t = m ? m[1].toLowerCase() : "(none)";
  byType[t] = (byType[t] || 0) + 1;
}

const files = execFileSync("git", ["log", `--author=${author}`, `--since=${since}`, "--name-only", "--format="], {
  cwd: repo,
  encoding: "utf8",
  maxBuffer,
});
const dirs = {};
for (const f of files.split("\n").filter(Boolean)) {
  const seg = f.split("/").slice(0, 2).join("/");
  dirs[seg] = (dirs[seg] || 0) + 1;
}
const topDirs = Object.entries(dirs)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 10);

const result = {
  source: "git",
  repo,
  author,
  since,
  total: lines.length,
  byMonth,
  byType,
  topDirs,
  collectedAt: new Date().toISOString(),
};

const json = JSON.stringify(result, null, 2);
if (out) fs.writeFileSync(out, json);
else console.log(json);
