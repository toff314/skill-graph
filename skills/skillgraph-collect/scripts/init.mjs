#!/usr/bin/env node
/**
 * 新员工初始化：写 ~/.skillgraph/me.json（Personal collection info card）。
 *
 * 大多数字段能自动探测，**不用手填**：
 *   - name / email：git config user.name / user.email（当前仓库）
 *   - repo：当前目录所属 git 仓库（git rev-parse --show-toplevel）
 *   - resume：自动在 当前目录 / ~/Downloads / ~/Desktop / ~ 找 *简历*.pdf、resume*.pdf
 *   - tenant：SKILLGRAPH_TENANT 环境变量，缺省 qianxin
 * 需要你补的只有 role（岗位）；也可以事后手改文件。
 *
 * 用法：
 *   node scripts/init.mjs                         # 全自动探测
 *   node scripts/init.mjs --role backend
 *   node scripts/init.mjs --role 后端开发 --name 张三 --resume /path/简历.pdf
 *   node scripts/init.mjs --out /tmp/me.json
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function git(cwd, args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const out = arg("out", path.join(os.homedir(), ".skillgraph", "me.json"));
let existing = {};
if (fs.existsSync(out)) {
  try {
    existing = JSON.parse(fs.readFileSync(out, "utf8"));
  } catch {}
}

const cwd = process.cwd();
const repoRoot = git(cwd, ["rev-parse", "--show-toplevel"]) || cwd;
const pick = (k) => arg(k) || existing[k] || "";

const repo = pick("repo") || repoRoot;
const name = pick("name") || git(repoRoot, ["config", "user.name"]) || process.env.USER || "";
const email = pick("email") || git(repoRoot, ["config", "user.email"]) || "";

function findResume() {
  const dirs = [cwd, path.join(os.homedir(), "Downloads"), path.join(os.homedir(), "Desktop"), os.homedir()];
  const re = /(简历|resume|CV).*\.pdf$/i;
  const hits = [];
  for (const d of dirs) {
    try {
      for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f);
        if (re.test(f) && fs.statSync(p).isFile()) hits.push({ p, t: fs.statSync(p).mtimeMs });
      }
    } catch {}
  }
  hits.sort((a, b) => b.t - a.t);
  return hits[0] ? hits[0].p : "";
}

const resume = pick("resume") || findResume();
const tenant = pick("tenant") || process.env.SKILLGRAPH_TENANT || "qianxin";
const role = pick("role");
const gradeP = pick("gradeP");
const gradeT = pick("gradeT");
const unit = pick("unit");
const since = pick("since") || `${new Date().getFullYear()}-01-01`;

const me = { tenant, name, email, role, gradeP, gradeT, unit, resume, repo, since };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(me, null, 2));

console.log("written:", out);
console.log(JSON.stringify(me, null, 2));
const missing = ["name", "email", "role"].filter((k) => !me[k]);
if (missing.length) {
  console.log(`\n提示：自动探测后还缺：${missing.join(", ")}。`);
  console.log("   role 可加 --role backend 或直接改 me.json；name/email 可设 git config。");
} else {
  console.log("\n✅ 信息卡就绪，可以直接说「采集我的技能图谱数据」");
}
