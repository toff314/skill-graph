#!/usr/bin/env node
/**
 * 环境自检：node scripts/doctor.mjs
 * 检查 node / git / pdftotext / me.json / 简历 / repo / jixiao CLI / auth
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const lines = [];
const mark = (icon, text) => lines.push(`${icon} ${text}`);

function hasCmd(cmd) {
  try {
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

mark("✅", `node ${process.version}`);
const gitOk = hasCmd("git");
mark(gitOk ? "✅" : "❌", gitOk ? "git 可用" : "git 未安装（跳过 Git 这一路）");
const pdfOk = hasCmd("pdftotext");
mark(pdfOk ? "✅" : "⚠️", pdfOk ? "pdftotext 可用（简历解析）" : "pdftotext 未安装（简历解析会跳过；apt install poppler-utils）");

const mePath = process.env.SKILLGRAPH_ME || path.join(os.homedir(), ".skillgraph", "me.json");
let me = null;
if (fs.existsSync(mePath)) {
  try {
    me = JSON.parse(fs.readFileSync(mePath, "utf8"));
  } catch {
    mark("❌", `${mePath} 不是合法 JSON`);
  }
  if (me) {
    const miss = ["name", "email", "role", "repo"].filter((k) => !me[k]);
    if (miss.length) mark("⚠️", `me.json 缺字段：${miss.join(", ")}（其余字段可选）`);
    else mark("✅", `me.json 就绪（${me.name} · ${me.role}${me.gradeT ? " · " + me.gradeT : ""}）`);

    if (!me.resume) {
      mark("⚠️", "resume 未填 —— 可选：没有简历时跳过 resume，其余路照常");
    } else if (fs.existsSync(me.resume)) {
      mark("✅", `简历存在：${me.resume}`);
    } else {
      mark("⚠️", `简历路径不存在：${me.resume}（会跳过 resume）`);
    }

    if (!me.repo) {
      mark("❌", "repo 未填（Git 统计需要）");
    } else if (!fs.existsSync(me.repo)) {
      mark("⚠️", `repo 路径不存在：${me.repo}`);
    } else {
      try {
        execFileSync("git", ["-C", me.repo, "rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
        mark("✅", `repo 是 git 仓库：${me.repo}`);
      } catch {
        mark("⚠️", `repo 不是 git 仓库：${me.repo}`);
      }
    }
  }
} else {
  mark("❌", `缺 ${mePath}（先跑 node scripts/init.mjs ... 或复制 references/me.example.json）`);
}

// jixiao CLI
const candidates = [process.env.JIXIAO_BIN, path.join(os.homedir(), "jixiao-cli", "jixiao"), "jixiao"].filter(Boolean);
let jixiao = null;
for (const c of candidates) {
  try {
    if (c.includes("/") ? fs.existsSync(c) : hasCmd(c)) {
      jixiao = c;
      break;
    }
  } catch {}
}
if (jixiao) mark("✅", `jixiao CLI：${jixiao}`);
else mark("⚠️", "jixiao CLI 未找到（跳过绩效；可装 ~/jixiao-cli 或 Windows 的 jixiao.exe）");

// jixiao auth
const authCandidates = [
  process.env.JIXIAO_AUTHORIZATION ? "(env JIXIAO_AUTHORIZATION)" : null,
  path.join(os.homedir(), ".config", "jixiao", "auth"),
  path.join(process.cwd(), ".auth"),
].filter(Boolean);
const auth = authCandidates.find((p) => p.startsWith("(") || (fs.existsSync(p) && fs.statSync(p).size > 20));
if (auth) mark("✅", `jixiao 凭据：${auth}`);
else mark("⚠️", "jixiao 凭据未找到（~/.config/jixiao/auth 或 env JIXIAO_AUTHORIZATION；只有 Windows/零信任环境可直连）");

mark("ℹ️", "MCP（工时系统 tengyun / wiki-mcp）由宿主配置：Agent 能调用 get_work_log_query / confluence_search 即可");

mark("ℹ️", "插件安装与全局参数在 SkillGraph 页面「系统 → 插件」配置（存表）；本机准备 MCP / CLI / 凭据见各 plugin README");

console.log(lines.join("\n"));
const bad = lines.filter((l) => l.startsWith("❌")).length;
const warn = lines.filter((l) => l.startsWith("⚠️")).length;
console.log(`\n诊断：${bad} 个阻塞项，${warn} 个可跳过项（缺哪路会在 build_personal 的 sources 里缺省）`);
