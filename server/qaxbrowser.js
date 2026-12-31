/**
 * 用「奇安信可信浏览器」跑 CDP：公司零信任（TrustAgent）只放行可信浏览器访问绩效系统等业务，
 * 服务端 node fetch 会被拒（TrustAgent 弹「请使用公司资产+奇安信可信浏览器访问此业务」）。
 * 这里起一个无头可信浏览器（独立临时 profile，不碰用户正在用的浏览器），用 CDP 在页面上下文里 fetch。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

/** 奇安信可信浏览器可执行文件路径（可用 QAXBROWSER_PATH 覆盖）；找不到返回空串 */
export function qaxbrowserPath() {
  if (process.env.QAXBROWSER_PATH && fs.existsSync(process.env.QAXBROWSER_PATH)) return process.env.QAXBROWSER_PATH;
  if (process.platform !== "win32") return "";
  const roots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], "C:\\Program Files", "C:\\Program Files (x86)"].filter(Boolean);
  for (const root of roots) {
    const p = path.join(root, "Qaxbrowser", "Application", "qaxbrowser.exe");
    if (fs.existsSync(p)) return p;
  }
  return "";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitJson(url, timeoutMs) {
  const until = Date.now() + timeoutMs;
  let lastErr = "";
  while (Date.now() < until) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return await r.json();
      lastErr = `HTTP ${r.status}`;
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
    await sleep(250);
  }
  throw new Error(`可信浏览器 CDP 未就绪：${lastErr}`);
}

/**
 * 打开无头可信浏览器，新建一个指向 url 的页面并连上 CDP。
 * 返回 { evaluate(expression) : Promise<any>, close() }；evaluate 在页面里 await 表达式并返回值。
 */
export async function openQaxPage(url, { timeoutMs = 25000 } = {}) {
  const exe = qaxbrowserPath();
  if (!exe) throw new Error("未找到奇安信可信浏览器（qaxbrowser.exe）：安装后重试，或用 QAXBROWSER_PATH 指定路径");
  if (typeof WebSocket !== "function") throw new Error("当前 Node 没有全局 WebSocket（需 Node ≥ 22 才能驱动可信浏览器）");

  const port = await freePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-qaxbrowser-"));
  const child = spawn(
    exe,
    ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, "--no-first-run", "--no-default-browser-check", "about:blank"],
    { stdio: "ignore" }
  );

  let ws = null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      ws && ws.close();
    } catch {
      /* ignore */
    }
    try {
      child.kill();
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }, 800).unref?.();
  };

  try {
    await waitJson(`http://127.0.0.1:${port}/json/version`, timeoutMs);
    const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then((r) => r.json());
    if (!target || !target.webSocketDebuggerUrl) throw new Error("可信浏览器没有返回可调试页面");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("CDP WebSocket 连接失败"));
    });
    let seq = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
    };
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, (m) => (m.error ? reject(new Error(`${method} 失败：${m.error.message || JSON.stringify(m.error)}`)) : resolve(m.result)));
        ws.send(JSON.stringify({ id, method, params }));
      });
    await send("Runtime.enable");
    // 等页面加载完成（未登录会被 SPA 重定向到登录页，只要是同源即可在页面里 fetch）
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      if (r && r.result && r.result.value === "complete") break;
      await sleep(300);
    }
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || "页面脚本执行失败");
      return r.result ? r.result.value : undefined;
    };
    return { evaluate, close };
  } catch (e) {
    close();
    throw e;
  }
}
