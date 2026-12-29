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

// ---- 插件配置自检：读 plugins/*/plugin.json 的 config（标准见 plugins/README.md） ----
const pluginDirs = [
  process.env.SKILLGRAPH_HOME && path.join(process.env.SKILLGRAPH_HOME, "plugins"),
  path.resolve(__dirname, "..", "..", "..", "plugins"),
  "~/bupt/skill-graph/plugins",
].filter(Boolean);
const pluginsDir = pluginDirs.find((d) => fs.existsSync(d));
const expandHome = (p) => (p && p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);

function checkConfig(c) {
  if (c.type === "mcp") return "manual";
  if (c.type === "file") {
    if (c.env && process.env[c.env]) return "ok";
    const p = expandHome(c.path);
    if (p && fs.existsSync(p) && fs.statSync(p).size > 0) return "ok";
    return `缺文件 ${c.path}` + (c.env ? ` 或 env ${c.env}` : "");
  }
  if (c.type === "env") return process.env[c.env] ? "ok" : `缺 env ${c.env}`;
  if (c.type === "cli") {
    if (c.env && process.env[c.env]) return "ok";
    const bins = c.bins || [];
    for (const b of bins) {
      if (b.includes("/") ? fs.existsSync(b) : hasCmd(b)) return "ok";
    }
    return `缺命令 ${bins.join(" / ")}`;
  }
  if (c.type === "me") return me && me[c.field] ? "ok" : `me.json 缺字段 ${c.field}`;
  return "manual";
}

if (pluginsDir) {
  const pids = fs.readdirSync(pluginsDir).filter((n) => !n.startsWith("_") && !n.startsWith("."));
  for (const pid of pids) {
    const f = path.join(pluginsDir, pid, "plugin.json");
    if (!fs.existsSync(f)) continue;
    let pj;
    try {
      pj = JSON.parse(fs.readFileSync(f, "utf8"));
    } catch {
      continue;
    }
    const items = Array.isArray(pj.config) ? pj.config : [];
    if (!items.length) continue;
    mark("📦", `插件 ${pj.id}（${pj.name}）`);
    for (const c of items) {
      const r = checkConfig(c);
      if (r === "ok") mark("✅", `  ${c.label}：${c.where}`);
      else if (r === "manual") mark("ℹ️", `  ${c.label}：${c.where}（${c.how || "由宿主配置"}）`);
      else mark(c.required ? "⚠️" : "⚪", `  ${c.label}：${r}（${c.how || c.where}）`);
    }
  }
} else {
  mark("ℹ️", "没找到 plugins/ 目录（设 SKILLGRAPH_HOME 指向 SkillGraph 仓库后可做插件配置自检）");
}

console.log(lines.join("\n"));
const bad = lines.filter((l) => l.startsWith("❌")).length;
const warn = lines.filter((l) => l.startsWith("⚠️")).length;
console.log(`\n诊断：${bad} 个阻塞项，${warn} 个可跳过项（缺哪路会在 build_personal 的 sources 里缺省）`);
