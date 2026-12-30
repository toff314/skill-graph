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
import { ttshituPredict } from "./ttshitu.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const BOSS_CLI_DIR = path.join(REPO_ROOT, "plugins", "boss", "boss-cli");
const DISPLAY = process.env.BOSS_DISPLAY || ":97";

const sessions = new Map(); // userId -> { browser, page, cdp, at }

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 页面正在跳转时 evaluate 会抛 Navigating frame was detached / context destroyed，重试即可 */
async function safeEval(page, fn, arg, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      return await page.evaluate(fn, arg);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (!/detached|destroyed|Cannot find context|Execution context/i.test(msg)) throw e;
      await sleep(400);
    }
  }
  return undefined;
}

/** 取 cookie：页面跳转会 detach page 级 CDP 会话，优先用浏览器级 Storage.getCookies（page.cookies），多级回退 */
async function getAllCookies(browser, page, cdp) {
  try {
    const list = await page.cookies();
    if (Array.isArray(list)) return list;
  } catch {
    /* ignore */
  }
  try {
    const { cookies } = await cdp.send("Network.getAllCookies");
    if (Array.isArray(cookies)) return cookies;
  } catch {
    /* ignore */
  }
  try {
    for (const p of await browser.pages()) {
      try {
        const list = await p.cookies();
        if (Array.isArray(list)) return list;
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}

/** 打开 BOSS 登录页并等表单真正就绪（登录页会自行重定向，刚 domcontentloaded 就操作会 Navigating frame was detached） */
async function openLoginPage(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto("https://www.zhipin.com/web/user/", { waitUntil: "domcontentloaded", timeout: 60000 });
    } catch {
      /* 跳转被打断，继续等 */
    }
    for (let i = 0; i < 30; i++) {
      const ok = await safeEval(page, () => !!document.querySelector('input[placeholder="手机号"]'));
      if (ok) {
        await sleep(800);
        return;
      }
      await sleep(500);
    }
  }
  throw new Error("BOSS 登录页加载失败，请重试");
}

function findChrome() {
  const cands = [process.env.CHROME_PATH];
  // playwright 浏览器缓存：Linux/macOS 在 ~/.cache/ms-playwright，Windows 在 %LOCALAPPDATA%\ms-playwright
  const pwRoots = [path.join(os.homedir(), ".cache", "ms-playwright")];
  if (process.env.LOCALAPPDATA) pwRoots.push(path.join(process.env.LOCALAPPDATA, "ms-playwright"));
  for (const pw of pwRoots) {
    if (!fs.existsSync(pw)) continue;
    for (const d of fs.readdirSync(pw).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
      cands.push(
        path.join(pw, d, "chrome-linux64", "chrome"),
        path.join(pw, d, "chrome-win64", "chrome.exe"),
        path.join(pw, d, "chrome-win", "chrome.exe")
      );
    }
  }
  cands.push("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    cands.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      ...(local ? [path.join(local, "Google", "Chrome", "Application", "chrome.exe")] : [])
    );
  }
  for (const c of cands) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error("没有找到 Chrome（可设 CHROME_PATH）");
}

/** 确保有 Xvfb 虚拟显示（无显示器 linux 下跑 headed Chrome 用）；Windows/macOS 直接跑 headed Chrome，不需要 Xvfb */
function ensureDisplay() {
  if (process.platform !== "linux") return DISPLAY;
  const sock = `/tmp/.X11-unix/X${DISPLAY.replace(":", "")}`;
  if (!fs.existsSync(sock)) {
    try {
      const p = spawn("Xvfb", [DISPLAY, "-screen", "0", "1280x900x24", "-nolisten", "tcp"], { detached: true, stdio: "ignore" });
      // 没装 Xvfb 时 spawn 异步 emit 'error'（ENOENT）：不监听会 uncaught 把 Node 进程带崩 → 前端只看到 "Failed to fetch"
      p.on("error", () => {});
      p.unref();
    } catch {
      /* ignore */
    }
  }
  return DISPLAY;
}

/** 等 X11 socket 就绪；返回是否可用（缺 Xvfb / 起不来 → false，由调用方抛可读错误） */
async function waitSock() {
  if (process.platform !== "linux") return true;
  const sock = `/tmp/.X11-unix/X${DISPLAY.replace(":", "")}`;
  for (let i = 0; i < 30 && !fs.existsSync(sock); i++) await sleep(100);
  return fs.existsSync(sock);
}

function displayUnavailableError() {
  return new Error(`X 显示（DISPLAY=${DISPLAY}）不可用：新环境缺少 Xvfb 或没启动（装：apt-get install -y xvfb），也可设 BOSS_DISPLAY 指向已有 X 显示`);
}

/**
 * 求解 BOSS 网关校验（code=37 环境异常）：照站点逻辑在 Xvfb 里开 Chrome 走一遍 security.html，
 * 让页面自己算 __zp_stoken__，再把新 cookie 列表交回去更新 session。
 */
export async function solveBossGateway(session, zpData) {
  const display = ensureDisplay();
  if (!(await waitSock())) throw displayUnavailableError();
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
    userDataDir: path.join(os.tmpdir(), "sg-boss-gateway-profile"),
    env: { ...process.env, DISPLAY: display },
  });
  try {
    const page = (await browser.pages())[0] || (await browser.newPage());
    const cdp = await page.createCDPSession();
    await cdp.send("Page.enable");
    if (keepDebug) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: keepDebug });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"
    );
    for (const c of session.cookies || []) {
      try {
        await page.setCookie({
          name: c.name,
          value: c.value,
          domain: c.domain || ".zhipin.com",
          path: c.path || "/",
          secure: !!c.secure,
          httpOnly: !!c.httpOnly,
        });
      } catch {
        /* ignore */
      }
    }
    const su =
      "https://www.zhipin.com/web/passport/zp/security.html" +
      "?seed=" + encodeURIComponent(zpData.seed) +
      "&name=" + encodeURIComponent(zpData.name) +
      "&ts=" + encodeURIComponent(zpData.ts) +
      "&callbackUrl=" + encodeURIComponent("https://www.zhipin.com/beijing/");
    await page.goto(su, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
    let redirected = false;
    const start = Date.now();
    while (Date.now() - start < 25000) {
      await sleep(1000);
      if (String(page.url()).includes("_security_check")) {
        redirected = true;
        break;
      }
    }
    if (!redirected) throw new Error("网关校验超时（未跳回回调页）");
    const all = await getAllCookies(browser, page, cdp);
    const zc = all.filter((c) => String(c.domain).includes("zhipin"));
    if (!zc.some((c) => c.name === "__zp_stoken__" && c.value)) throw new Error("网关校验后没有拿到 __zp_stoken__");
    return zc.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      expires: c.expires,
    }));
  } finally {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
  }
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
  if (!(await waitSock())) throw displayUnavailableError();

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
    await openLoginPage(page);
    // 切到「APP扫码登录」tab（不点发送验证码，避免触发极验/风控）
    await safeEval(page, () => {
      const el = [...document.querySelectorAll("*")].find((e) => (e.innerText || "").trim() === "APP扫码登录" && e.children.length === 0);
      if (el) el.click();
    });
    await sleep(1500);
    // 等二维码图片加载完成（blob img，宽 ≥ 150）
    let qrEl = null;
    for (let i = 0; i < 40; i++) {
      let h = null;
      try {
        h = await page.evaluateHandle(() => {
          const list = [...document.querySelectorAll("img")].filter(
            (x) => String(x.src || "").startsWith("blob:") && x.width >= 150 && x.complete && x.naturalWidth > 0
          );
          return list[0] || null;
        });
      } catch {
        await sleep(250);
        continue;
      }
      qrEl = h.asElement();
      if (qrEl) break;
      await sleep(250);
    }
    let buf = null;
    try {
      buf = qrEl ? await qrEl.screenshot({ type: "png" }) : await page.screenshot({ type: "png" });
    } catch {
      buf = await page.screenshot({ type: "png" });
    }
    sessions.set(userId, { browser, page, cdp, at: Date.now(), kind: "qr" });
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

const qrPolling = new Set(); // 串行化同一用户的扫码轮询，避免上一轮还在取 token 时并发轮询竞态

export async function pollBossQrLogin(userId) {
  const s = sessions.get(userId);
  if (!s || s.kind !== "qr") return { status: "none" };
  if (qrPolling.has(userId)) return { status: "pending" };
  qrPolling.add(userId);
  try {
    return await doPollQr(userId);
  } finally {
    qrPolling.delete(userId);
  }
}

async function doPollQr(userId) {
  const s = sessions.get(userId);
  if (!s || s.kind !== "qr") return { status: "none" };
  if (Date.now() - s.at > 6 * 60 * 1000) {
    await closeBossLogin(userId);
    return { status: "expired" };
  }
  try {
    const cookies = await getAllCookies(s.browser, s.page, s.cdp);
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


// ---------------- 手机号 + 验证码登录（COE/管理员；极验用 ttshitu 解） ----------------

async function mouseClick(page, x, y) {
  await page.mouse.move(x - 30 - Math.random() * 20, y - 12 - Math.random() * 12);
  await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.down();
  await sleep(60 + Math.random() * 60);
  await page.mouse.up();
}

/** 滑块拼图：截图题面 → ttshitu 单缺口识别（typeid 33）拿 X 距离 → 拟人拖动 */
async function solveGeetestSlider(page) {
  const box = await page.evaluate(() => {
    const el = document.querySelector(".geetest_window") || document.querySelector(".geetest_widget") || document.querySelector(".geetest_canvas_bg");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  if (!box || box.width < 50) throw new Error("没找到滑块题面");
  const shot = await page.screenshot({ clip: box });
  const xStr = await ttshituPredict(shot, "33");
  const gapX = Number(String(xStr).split(",")[0].trim());
  console.log("[boss-sms] slider gapX:", xStr, "box:", JSON.stringify(box));
  if (!Number.isFinite(gapX) || gapX <= 0) throw new Error(`滑块识别结果无效：${xStr}`);

  const slide = await page.evaluate(() => {
    const el = document.querySelector(".geetest_slider") || document.querySelector(".geetest_slider_track");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  if (!slide) throw new Error("没找到滑块手柄");
  const sx = slide.x + 22;
  const sy = slide.y + slide.height / 2;
  const dist = gapX;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = 1 - Math.pow(1 - t, 3);
    const nx = sx + dist * ease + (Math.random() - 0.5) * 2;
    const ny = sy + (Math.random() - 0.5) * 3;
    await page.mouse.move(nx, ny);
    await sleep(8 + Math.random() * 14);
  }
  await page.mouse.move(sx + dist + 3, sy);
  await sleep(90 + Math.random() * 60);
  await page.mouse.move(sx + dist, sy);
  await sleep(120 + Math.random() * 80);
  await page.mouse.up();
  await sleep(1800);
}

/** 点选题：截图题面 → ttshitu 点选 1~4 坐标（typeid 27）→ 依序点击 → 点「确认」 */
async function solveGeetestClick(page) {
  // 等图片加载
  for (let i = 0; i < 20; i++) {
    const loading = await page.evaluate(() => !!document.querySelector(".geetest_item_loading"));
    if (!loading) break;
    await sleep(300);
  }
  const box = await page.evaluate(() => {
    const el = document.querySelector(".geetest_widget") || document.querySelector(".geetest_fullpage_click_box");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  if (!box || box.width < 100) throw new Error("没找到点选题面");
  const shot = await page.screenshot({ clip: box });
  let res = "";
  try {
    res = await ttshituPredict(shot, "27");
  } catch (e) {
    console.log("[boss-sms] click ttshitu error:", e.message, "box:", JSON.stringify(box));
    throw e;
  }
  console.log("[boss-sms] click pts:", res, "box:", JSON.stringify(box));
  const pts = String(res)
    .split("|")
    .map((x) => x.split(",").map(Number))
    .filter((p) => p.length === 2 && p.every(Number.isFinite));
  if (!pts.length) throw new Error(`点选识别结果无效：${res}`);
  for (const [px, py] of pts) {
    const tx = box.x + px;
    const ty = box.y + py;
    await page.mouse.move(tx - 12, ty - 10);
    await page.mouse.move(tx, ty, { steps: 4 });
    await sleep(100 + Math.random() * 120);
    await page.mouse.click(tx, ty);
    await sleep(350 + Math.random() * 300);
  }
  // 点「确认」
  const ok = await page.evaluate(() => {
    const els = [...document.querySelectorAll("[class*=geetest] *")].filter(
      (e) => (e.innerText || "").trim() === "确认" && e.children.length === 0
    );
    const el = els[els.length - 1];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (ok) await mouseClick(page, ok.x, ok.y);
  await sleep(1800);
}

async function buildBossSession(page, cdp) {
  const cookies = await getAllCookies(page.browser(), page, cdp);
  const zc = (cookies || []).filter((c) => String(c.domain).includes("zhipin")).map((c) => ({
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
    await page.goto("https://www.zhipin.com/beijing/?seoRefer=index", { waitUntil: "domcontentloaded", timeout: 60000 });
    await sleep(1500);
    token = await page.evaluate(() => (window._PAGE && window._PAGE.token) || "");
    if (String(token).includes("|")) token = String(token).split("|")[0];
  } catch {
    /* ignore */
  }
  return { cookies: zc, token: token || "", at: new Date().toISOString() };
}

/** 第 1 步：填手机号 → 发送验证码 → 自动过极验（点选/滑块）→ 等 send/smsCodeV2 成功 */
export async function startBossSmsLogin(userId, phone) {
  await closeBossLogin(userId);
  const display = ensureDisplay();
  if (!(await waitSock())) throw displayUnavailableError();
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

    let smsResp = null;
    page.on("response", async (r) => {
      try {
        if (r.url().includes("send/smsCodeV2")) smsResp = await r.json();
      } catch {
        /* ignore */
      }
    });

    await openLoginPage(page);
    let typed = false;
    for (let i = 0; i < 5 && !typed; i++) {
      try {
        const phoneInput = await page.$('input[placeholder="手机号"]');
        if (!phoneInput) {
          await sleep(400);
          continue;
        }
        await phoneInput.click();
        await phoneInput.type(String(phone), { delay: 30 });
        typed = true;
      } catch {
        await sleep(400);
      }
    }
    if (!typed) throw new Error("填写手机号失败，请重试");
    try {
      const cb = await page.$("input[type=checkbox]");
      if (cb) await cb.click();
    } catch {
      /* 页面跳转打断，忽略 */
    }
    await sleep(300);

    await safeEval(page, () => {
      const el = [...document.querySelectorAll("*")].find((e) => (e.innerText || "").trim() === "发送验证码" && e.children.length === 0);
      if (el) el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    // 极验可能先出「点击按钮进行验证」也可能直接出题（滑块 / 点选），统一轮询处理
    let radarClicked = false;
    let solveCount = 0;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && !smsResp) {
      const st =
        (await safeEval(page, () => {
          const rb = document.querySelector(".geetest_radar_btn");
          let radar = null;
          if (rb) {
            const r = rb.getBoundingClientRect();
            if (r.width) radar = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          }
          const slider = !!document.querySelector(".geetest_slider");
          const click = (document.body.innerText || "").includes("依次点击");
          return { radar, slider, click };
        })) || {};

      if (st.radar && !radarClicked) {
        try {
          await mouseClick(page, st.radar.x, st.radar.y);
        } catch {
          /* 页面跳转打断，下轮重试 */
        }
        radarClicked = true;
        await sleep(1000);
        continue;
      }
      if (st.slider || st.click) {
        if (solveCount >= 2) break;
        solveCount++;
        console.log("[boss-sms] challenge:", st.slider ? "slider" : "click", "attempt", solveCount);
        try {
          if (st.slider) await solveGeetestSlider(page);
          else await solveGeetestClick(page);
        } catch (e) {
          console.log("[boss-sms] solve error:", e.message);
        }
        await sleep(1500);
        continue;
      }
      await sleep(500);
    }

    // 等短信接口返回（极验通过后自动触发）
    for (let i = 0; i < 30 && !smsResp; i++) await sleep(500);
    console.log("[boss-sms] smsResp:", JSON.stringify(smsResp));
    if (!smsResp) {
      const pageTxt = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200)).catch(() => "");
      console.log("[boss-sms] page after solve:", pageTxt);
      throw new Error("极验验证未通过（未发出短信），请重试");
    }
    if (Number(smsResp.code) !== 0) throw new Error(`发送验证码失败：${smsResp.message || smsResp.code}`);

    sessions.set(userId, { browser, page, cdp, at: Date.now(), kind: "sms" });
    return { ok: true, message: "验证码已发送" };
  } catch (e) {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/** 第 2 步：填验证码 → 点登录 → 等 cookie zp_at → 取 session */
export async function verifyBossSmsLogin(userId, code) {
  const s = sessions.get(userId);
  if (!s || s.kind !== "sms") throw new Error("没有进行中的登录，请先获取验证码");
  const { page, cdp } = s;
  let typed = false;
  for (let i = 0; i < 5 && !typed; i++) {
    try {
      const input = await page.$('input[placeholder="短信验证码"]');
      if (!input) {
        await sleep(400);
        continue;
      }
      await input.click();
      await input.type(String(code), { delay: 40 });
      typed = true;
    } catch {
      await sleep(400);
    }
  }
  if (!typed) throw new Error("没找到验证码输入框");
  await sleep(300 + Math.random() * 200);

  await safeEval(page, () => {
    const el = [...document.querySelectorAll("*")].find((e) => (e.innerText || "").trim() === "登录/注册" && e.children.length === 0);
    if (el) el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });

  let logged = false;
  for (let i = 0; i < 60; i++) {
    const cookies = await getAllCookies(page.browser(), page, cdp);
    if ((cookies || []).some((c) => String(c.domain).includes("zhipin") && c.name === "zp_at" && c.value)) {
      logged = true;
      break;
    }
    await sleep(500);
  }
  if (!logged) throw new Error("登录未完成（验证码错误或需要额外验证）");

  const session = await buildBossSession(page, cdp);
  await closeBossLogin(userId);
  return { status: "ok", session };
}
