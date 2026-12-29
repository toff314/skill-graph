#!/usr/bin/env node
/**
 * 合并五路采集结果 → personal-data.json + summary.md
 * 用法：node build_personal.mjs --dir <采集目录>
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dir = arg("dir", ".");
const read = (f) => {
  const p = path.join(dir, f);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

const git = read("git.json");
const resume = read("resume.json");
const tengyun = read("tengyun.json");
const jixiao = read("jixiao.json");
const wiki = read("wiki.json");

const sources = {};

if (git) {
  sources.git = {
    available: true,
    total: git.total || 0,
    since: git.since,
    byType: git.byType || {},
    topDirs: (git.topDirs || []).slice(0, 5).map((x) => x[0]),
  };
}

if (resume) {
  sources.resume = { available: true, chars: resume.chars || 0, keywords: resume.keywords || [] };
}

if (tengyun) {
  const worklogs = Array.isArray(tengyun) ? tengyun : tengyun.worklogs || [];
  const tasks = Array.isArray(tengyun.tasks) ? tengyun.tasks : tengyun.tasks || [];
  const projects = Array.isArray(tengyun.projects) ? tengyun.projects : (tengyun.projects && tengyun.projects.projects) || [];
  const totalHours = worklogs.reduce((s, w) => s + (Number(w.hours) || (w.period ? w.period / 60 : 0) || 0), 0);
  const prj = {};
  worklogs.forEach((w) => {
    const n = w.projectName || w.project;
    if (n) prj[n] = (prj[n] || 0) + (Number(w.hours) || 0);
  });
  const topProjects = Object.entries(prj)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, hours]) => ({ name, hours: Math.round(hours * 10) / 10 }));
  sources.tengyun = {
    available: true,
    worklogs: worklogs.length,
    totalHours: Math.round(totalHours * 10) / 10,
    tasks: tasks.length,
    projects: projects.length,
    topProjects,
  };
}

if (jixiao) {
  const p = jixiao.participant || {};
  const sold = p.sold || {};
  const superior = jixiao.superiorIndicators || {};
  const superList = Array.isArray(superior) ? superior : superior.superIndicators || [];
  const detail = jixiao.detail || {};
  sources.jixiao = {
    available: true,
    period: jixiao.period || null,
    name: p.name || sold.staffName || "",
    unit: sold.unitFullName || sold.unitName || "",
    superior: sold.superiorName || "",
    indicatorCount: (detail.workResult || []).length + (detail.processManagement || []).length,
    superiorIndicatorCount: Array.isArray(superList) ? superList.length : 0,
  };
}

if (wiki) {
  const pages = Array.isArray(wiki) ? wiki : wiki.pages || [];
  sources.wiki = { available: true, pages: pages.length, top: pages.slice(0, 5).map((p) => p.title || "") };
}

const personal = {
  format: "skillgraph-personal-v1",
  generatedAt: new Date().toISOString(),
  sources,
  raw: { git, resume, tengyun, jixiao, wiki },
};

fs.writeFileSync(path.join(dir, "personal-data.json"), JSON.stringify(personal, null, 2));

const L = [];
L.push("# SkillGraph 个人数据采集摘要", "", `生成时间：${personal.generatedAt}`, "");
for (const [name, s] of Object.entries(sources)) {
  if (!s.available) continue;
  L.push(`## ${name}`);
  if (name === "git") L.push(`- 提交数：${s.total}（since ${s.since}）`, `- 类型：${JSON.stringify(s.byType)}`, `- Top 目录：${s.topDirs.join(" / ")}`);
  if (name === "resume") L.push(`- 字数：${s.chars}`, `- 关键词：${s.keywords.join("、")}`);
  if (name === "tengyun") L.push(`- 工时记录：${s.worklogs} 条，合计 ${s.totalHours} 小时`, `- 任务：${s.tasks}，项目：${s.projects}`, `- Top 项目：${s.topProjects.map((x) => `${x.name} ${x.hours}h`).join(" / ")}`);
  if (name === "jixiao") L.push(`- 姓名：${s.name}`, `- 考核单元：${s.unit}`, `- 我的指标：${s.indicatorCount} 条；上级指标：${s.superiorIndicatorCount} 条`);
  if (name === "wiki") L.push(`- 文章：${s.pages} 篇`, `- 最近：${s.top.join(" / ")}`);
  L.push("");
}
L.push("> 缺失的数据源不会报错，会在 personal-data.json 的 sources 里显示可用性。");

fs.writeFileSync(path.join(dir, "summary.md"), L.join("\n"));
console.log("written:", path.join(dir, "personal-data.json"), "and summary.md");
console.log("sources:", Object.keys(sources).join(", "));

if (process.argv.includes("--pack")) {
  const stamp = new Date().toISOString().slice(0, 10);
  const tgz = path.join(dir, `personal-data-${stamp}.tgz`);
  const files = ["personal-data.json", "summary.md", "git.json", "resume.json", "tengyun.json", "jixiao.json", "wiki.json"].filter((f) =>
    fs.existsSync(path.join(dir, f))
  );
  execFileSync("tar", ["-czf", tgz, "-C", dir, ...files]);
  console.log("packed:", tgz);
}
