/**
 * ttshitu（图鉴）打码平台：极验滑块 / 点选。
 * 凭证：环境变量 TTSHITU_USER / TTSHITU_PASS，或 ~/.skillgraph/ttshitu.json（{username,password}，不进仓库）。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function loadTtshituCreds() {
  const u = process.env.TTSHITU_USER;
  const p = process.env.TTSHITU_PASS;
  if (u && p) return { username: u, password: p };
  const f = path.join(os.homedir(), ".skillgraph", "ttshitu.json");
  if (fs.existsSync(f)) {
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      if (j.username && j.password) return { username: j.username, password: j.password };
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** 调用 ttshitu /predict；返回 result 字符串（滑块=距离/坐标，点选=x,y|x,y） */
export async function ttshituPredict(imageBuffer, typeid, { content = "", timeoutMs = 60000 } = {}) {
  const creds = loadTtshituCreds();
  if (!creds) throw new Error("未配置 ttshitu 凭证（~/.skillgraph/ttshitu.json 或 TTSHITU_USER/TTSHITU_PASS）");
  const body = {
    username: creds.username,
    password: creds.password,
    typeid: String(typeid),
    image: Buffer.from(imageBuffer).toString("base64"),
  };
  if (content) body.content = content;
  const resp = await fetch("http://api.ttshitu.com/predict", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await resp.json();
  if (!json || !json.success) throw new Error(`ttshitu: ${(json && json.message) || "识别失败"}`);
  return json.data && json.data.result;
}
