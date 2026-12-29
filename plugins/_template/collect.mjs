#!/usr/bin/env node
/**
 * 插件采集脚本模板。
 * 约定：读 --out 输出路径（或 ${OUT} 环境变量），产物写到该文件；退出码 0 = 成功。
 * 用法：node collect.mjs --out /path/to/my-plugin.json
 */
import fs from "node:fs";
import path from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const out = arg("out", process.env.OUT ? path.join(process.env.OUT, "my-plugin.json") : "");

// TODO: 在这里取数（调本机 CLI / MCP / 读文件），拼成归一化结构
const result = {
  source: "my-plugin",
  collectedAt: new Date().toISOString(),
  items: [],
};

const json = JSON.stringify(result, null, 2);
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, json);
  console.error(`written: ${out}`);
} else {
  console.log(json);
}
