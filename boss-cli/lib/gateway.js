'use strict';
/**
 * BOSS直聘 网关校验（code=37 环境异常）求解。
 *
 * 站点行为（main.js）：
 *   code=37 → zpData: {seed, name, ts}
 *   → 浏览器跳到 /web/passport/zp/security.html?seed=&name=&ts=&callbackUrl=
 *   → 页面加载 /web/passport/zp/security-js/<name>.js，执行 ABC(seed, ts) 生成 __zp_stoken__ 写 cookie
 *   → 跳回 callbackUrl，后续请求带这个 cookie 即可。
 *
 * 实测：在 node 里用 vm 跑 ABC 得到的 token 服务端不认（脚本把 navigator/screen 等环境也算进了 token），
 * 所以这里直接用 puppeteer 开一个（有界面的）Chrome 走一遍站点自己的 security.html 流程，
 * 然后用 CDP 把算好的 cookie 读回来更新 session。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const sessionLib = require('./session');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function solveGateway(session, zpData) {
  const puppeteer = require('puppeteer-core');
  const { findChrome } = require('./login');
  const executablePath = findChrome();
  const userDataDir = path.join(os.tmpdir(), 'boss-cli-gateway-profile');
  const keepDebugFile = path.join(__dirname, 'keep-debug.js');
  const keepDebug = fs.existsSync(keepDebugFile) ? fs.readFileSync(keepDebugFile, 'utf8') : '';

  console.log('[gateway] 触发网关校验，正在打开浏览器完成 security 校验…');
  const browser = await puppeteer.launch({
    executablePath: executablePath,
    headless: false, // 实测 headless / webdriver=true 时服务端不认生成的 token
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled', '--window-size=1200,860'],
    defaultViewport: { width: 1200, height: 860 },
    userDataDir: userDataDir,
  });

  try {
    const page = (await browser.pages())[0] || (await browser.newPage());
    const cdp = await page.createCDPSession();
    await cdp.send('Page.enable');
    if (keepDebug) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: keepDebug });
    await page.setUserAgent(UA);

    for (const c of session.cookies || []) {
      try {
        await page.setCookie({
          name: c.name, value: c.value,
          domain: c.domain || '.zhipin.com', path: c.path || '/',
          secure: !!c.secure, httpOnly: !!c.httpOnly,
        });
      } catch (e) {}
    }

    const su = 'https://www.zhipin.com/web/passport/zp/security.html'
      + '?seed=' + encodeURIComponent(zpData.seed)
      + '&name=' + encodeURIComponent(zpData.name)
      + '&ts=' + encodeURIComponent(zpData.ts)
      + '&callbackUrl=' + encodeURIComponent('https://www.zhipin.com/beijing/');
    await page.goto(su, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(function () {});

    // 等它跳回回调页（_security_check=1_xxx）
    const start = Date.now();
    let redirected = false;
    while (Date.now() - start < 20000) {
      await sleep(1000);
      const u = page.url();
      if (u.indexOf('_security_check') >= 0) { redirected = true; break; }
    }
    if (!redirected) throw new Error('网关校验超时（未跳回回调页）');

    const all = (await cdp.send('Network.getAllCookies')).cookies || [];
    const zc = all.filter(function (c) { return c.domain.indexOf('zhipin') >= 0; });
    if (!zc.some(function (c) { return c.name === '__zp_stoken__' && c.value; })) {
      throw new Error('网关校验后没有拿到 __zp_stoken__');
    }
    session.cookies = zc.map(function (c) {
      return { name: c.name, value: c.value, domain: c.domain, path: c.path, secure: !!c.secure, httpOnly: !!c.httpOnly, expires: c.expires };
    });
    try { sessionLib.saveSession(session); } catch (e) {}
    console.log('[gateway] 完成，已更新 session 里的 cookie（__zp_stoken__ 等）');
    return true;
  } finally {
    try { await browser.close(); } catch (e) {}
  }
}

module.exports = { solveGateway: solveGateway };
