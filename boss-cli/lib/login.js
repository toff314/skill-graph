'use strict';
/**
 * 登录：用 puppeteer 打开一个 BOSS直聘 登录窗口（独立临时 profile），
 * 用户扫码/验证码登录成功后，通过 CDP 读取 Chrome 内存里的 cookie（不需要解密）并保存。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  throw new Error('没有找到 Chrome/Edge，可设置环境变量 CHROME_PATH 指定');
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function login(opts) {
  opts = opts || {};
  const puppeteer = require('puppeteer-core');
  const executablePath = findChrome();
  const userDataDir = path.join(os.tmpdir(), 'boss-cli-login-profile');
  const keepDebugFile = path.join(__dirname, 'keep-debug.js');
  const keepDebug = fs.existsSync(keepDebugFile) ? fs.readFileSync(keepDebugFile, 'utf8') : '';

  console.log('[login] Chrome:', executablePath);
  console.log('[login] 正在打开登录窗口，请在窗口中扫码（或验证码）登录…');

  const browser = await puppeteer.launch({
    executablePath: executablePath,
    headless: false,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled', '--window-size=1200,860'],
    defaultViewport: { width: 1200, height: 860 },
    userDataDir: userDataDir,
  });

  try {
    const page = (await browser.pages())[0] || (await browser.newPage());
    const cdp = await page.createCDPSession();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    if (keepDebug) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: keepDebug });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36');

    await page.goto('https://www.zhipin.com/web/user/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log('[login] 页面已打开：https://www.zhipin.com/web/user/');
    console.log('[login] 提示：页面上有「APP扫码登录 / 验证码登录」，完成后 CLI 会自动检测…');

    const timeoutMs = (opts.timeout || 300) * 1000; // 默认 5 分钟
    const started = Date.now();
    let loggedIn = false;
    while (Date.now() - started < timeoutMs) {
      await sleep(2000);
      let cookies = [];
      try { cookies = (await cdp.send('Network.getAllCookies')).cookies || []; } catch (e) { continue; }
      const zc = cookies.filter(function (c) { return c.domain.indexOf('zhipin') >= 0; });
      const logged = zc.some(function (c) { return c.name === 'zp_at' && c.value; });
      if (logged) { loggedIn = true; break; }
    }
    if (!loggedIn) throw new Error('等待登录超时（没有检测到登录 cookie zp_at）');

    // 登录成功：取所有 zhipin cookie
    const all = (await cdp.send('Network.getAllCookies')).cookies || [];
    const cookies = all.filter(function (c) { return c.domain.indexOf('zhipin') >= 0; })
      .map(function (c) { return { name: c.name, value: c.value, domain: c.domain, path: c.path, secure: !!c.secure, httpOnly: !!c.httpOnly, expires: c.expires }; });

    // 取 token：登录后回到首页读 window._PAGE.token
    let token = '';
    try {
      await page.goto('https://www.zhipin.com/beijing/?seoRefer=index', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(1500);
      token = await page.evaluate(function () { return (window._PAGE && window._PAGE.token) || ''; });
      if (token && token.indexOf('|') >= 0) token = token.split('|')[0];
    } catch (e) {}

    return { cookies: cookies, token: token || '' };
  } finally {
    try { await browser.close(); } catch (e) {}
  }
}

module.exports = { login: login, findChrome: findChrome };
