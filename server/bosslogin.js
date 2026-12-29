/**
 * BOSS 直聘「扫码登录」（服务端 Xvfb + Chrome）：
 *   startBossQrLogin(userId) → 打开登录页 → 切到「APP扫码登录」→ 截二维码 PNG（dataURL）
 *   pollBossQrLogin(userId)  → 轮询 cookie zp_at → 成功则取 cookies + token（session）
 * 说明：扫码登录不需要极验；不要用短信验证码接口（会触发极验/风控）。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const BOSS_CLI_DIR = path.join(REPO_ROOT, "plugins", "boss", "boss-cli");
const DISPLAY = process.env.BOSS_DISPLAY || ":97";

const sessions = new Map(); // userId -> { browser, page, cdp, at }

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function findChrome() {
  const cands = [process.env.CHROME_PATH];
  const pw = path.join(os.homedir(), ".cache", "ms-playwright");
  if (fs.existsSync(pw)) {
    for (const d of fs.readdirSync(pw).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
      cands.push(path.join(pw, d, "chrome-linux64", "chrome"));
    }
  }
  cands.push("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  for (const c of cands) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error("没有找到 Chrome（可设 CHROME_PATH）");
}

/** 确保有 Xvfb 虚拟显示（无显示器 linux 下跑 headed Chrome 用） */
function ensureDisplay() {
  const sock = `/tmp/.X11-unix/X${DISPLAY.replace(":", "")}`;
  if (!fs.existsSync(sock)) {
    try {
      const p = spawn("Xvfb", [DISPLAY, "-screen", "0", "1280x900x24", "-nolisten", "tcp"], { detached: true, stdio: "ignore" });
      p.unref();
    } catch {
      /* ignore */
    }
  }
  return DISPLAY;
}

async function waitSock() {
  const sock = `/tmp/.X11-unix/X${DISPLAY.replace(":", "")}`;
  for (let i = 0; i < 30 && !fs.existsSync(sock); i++) await sleep(100);
}

export async function closeBossLogin(userId) {
  const s = sessions.get(userId);
  if (!s) return;
  sessions.delete(userId);
  try {
    await s.browser.close();
  } catch {
    /* ignore */
  }
}

export async function startBossQrLogin(userId) {
  await closeBossLogin(userId);
  const display = ensureDisplay();
  await waitSock();

  const require = createRequire(import.meta.url);
  const puppeteer = require(path.join(BOSS_CLI_DIR, "node_modules", "puppeteer-core"));
  const keepDebugPath = path.join(BOSS_CLI_DIR, "lib", "keep-debug.js");
  const keepDebug = fs.existsSync(keepDebugPath) ? fs.readFileSync(keepDebugPath, "utf8") : "";

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: false,
    ignoreDefaultArgs: ["--enable-automation"],
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-blink-features=AutomationControlled",
      "--window-size=1200,860",
    ],
    defaultViewport: { width: 1200, height: 860 },
    env: { ...process.env, DISPLAY: display },
  });

  try {
    const page = (await browser.pages())[0] || (await browser.newPage());
    const cdp = await page.createCDPSession();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    if (keepDebug) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: keepDebug });
    await page.setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36");
    await page.goto("https://www.zhipin.com/web/user/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await sleep(2000);
    // 切到「APP扫码登录」tab（不点发送验证码，避免触发极验/风控）
    await page.evaluate(() => {
      const el = [...document.querySelectorAll("*")].find((e) => (e.innerText || "").trim() === "APP扫码登录" && e.children.length === 0);
      if (el) el.click();
    });
    await sleep(1500);
    // 等二维码图片加载完成（blob img，宽 ≥ 150）
    let qrEl = null;
    for (let i = 0; i < 40; i++) {
      const h = await page.evaluateHandle(() => {
        const list = [...document.querySelectorAll("img")].filter(
          (x) => String(x.src || "").startsWith("blob:") && x.width >= 150 && x.complete && x.naturalWidth > 0
        );
        return list[0] || null;
      });
      qrEl = h.asElement();
      if (qrEl) break;
      await sleep(250);
    }
    const buf = qrEl ? await qrEl.screenshot({ type: "png" }) : await page.screenshot({ type: "png" });
    sessions.set(userId, { browser, page, cdp, at: Date.now() });
    return { qr: `data:image/png;base64,${Buffer.from(buf).toString("base64")}` };
  } catch (e) {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
    throw e;
  }
}

export async function pollBossQrLogin(userId) {
  const s = sessions.get(userId);
  if (!s) return { status: "none" };
  if (Date.now() - s.at > 6 * 60 * 1000) {
    await closeBossLogin(userId);
    return { status: "expired" };
  }
  try {
    const { cookies } = await s.cdp.send("Network.getAllCookies");
    const zc = (cookies || []).filter((c) => String(c.domain).includes("zhipin"));
    const logged = zc.some((c) => c.name === "zp_at" && c.value);
    if (!logged) return { status: "pending" };

    const sessionCookies = zc.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      expires: c.expires,
    }));
    let token = "";
    try {
      await s.page.goto("https://www.zhipin.com/beijing/?seoRefer=index", { waitUntil: "domcontentloaded", timeout: 60000 });
      await sleep(1500);
      token = await s.page.evaluate(() => (window._PAGE && window._PAGE.token) || "");
      if (String(token).includes("|")) token = String(token).split("|")[0];
    } catch {
      /* ignore */
    }
    await closeBossLogin(userId);
    return { status: "ok", session: { cookies: sessionCookies, token: token || "", at: new Date().toISOString() } };
  } catch (e) {
    return { status: "error", error: String(e.message || e) };
  }
}
