#!/usr/bin/env node
'use strict';
/**
 * har-capture —— 用 CDP 抓 HAR 的小工具（不依赖 DevTools 界面，站点拦 F12 也没用）
 *
 * 用法：
 *   node har-capture.js                       打开 Chrome，操作页面；回到终端按 Ctrl+C 结束并写 HAR
 *   node har-capture.js --url https://xxx     打开后直接跳到该地址
 *   node har-capture.js --out my.har.json     指定输出文件（默认 ./capture-<时间>.har.json）
 *   node har-capture.js --seconds 30          30 秒后自动结束（自动化/测试用）
 *   node har-capture.js --profile <dir>       指定 Chrome profile 目录（默认 ~/.har-capture-profile，可保留登录态）
 *   node har-capture.js --max-body 256         单个响应体最多存多少 KB（默认 512）；超了不拉取，只写占位
 *   node har-capture.js --no-body              完全导响应体（像 DevTools 的 Export HAR sanitized，文件小很多）
 *   node har-capture.js --include api/         只录 URL 包含该正则的请求
 *   node har-capture.js --exclude log          跳过 URL 匹配该正则的请求
 *   （豆包这类站点的 SSE 流 / 大响应很容易把 HAR 撑到几百 MB，默认每包限 512KB，可用 --max-body 调）
 *
 * 它做的事：
 *   - 用 puppeteer 起一个真实的（有界面的）Chrome，打开一个 CDP 会话
 *   - Network 域全程记录请求/响应（含 POST body、响应体），结束时组装成 HAR 1.2
 *   - 自动注入 keep-debug.js（如果同目录 ../chrome-extensions/keep-debug/keep-debug.js 存在）：
 *     防站点反调试关闭页面、并还原被劫持的 F12/Ctrl+Shift+I 快捷键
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
  for (const p of candidates) { try { if (fs.existsSync(p)) return p; } catch (e) {} }
  throw new Error('没找到 Chrome/Edge，可设置环境变量 CHROME_PATH');
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1];
      if (v !== undefined && !v.startsWith('--')) { opts[k] = v; i++; } else opts[k] = true;
    }
  }
  return opts;
}

function headersToHar(headers) {
  return Object.keys(headers || {}).map(function (k) { return { name: k, value: String(headers[k]) }; });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const puppeteer = require('puppeteer-core');

  const outFile = opts.out || path.join(process.cwd(), 'capture-' + new Date().toISOString().replace(/[:.]/g, '-') + '.har.json');
  const profileDir = opts.profile || path.join(os.homedir(), '.har-capture-profile');
  const kdFile = path.join(__dirname, '..', 'chrome-extensions', 'keep-debug', 'keep-debug.js');
  const keepDebug = fs.existsSync(kdFile) ? fs.readFileSync(kdFile, 'utf8') : '';

  // 体积限制：单个响应体最多存 maxBody 字节（默认 512KB）；超了不拉取 getResponseBody，只写占位
  const maxBody = opts['max-body'] !== undefined ? Math.max(0, Number(opts['max-body']) * 1024) : 512 * 1024;
  const noBody = !!opts['no-body'];
  const includeRe = opts.include ? new RegExp(String(opts.include), 'i') : null;
  const excludeRe = opts.exclude ? new RegExp(String(opts.exclude), 'i') : null;

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: false,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled', '--window-size=1280,900'],
    defaultViewport: { width: 1280, height: 900 },
    userDataDir: profileDir,
  });

  const page = (await browser.pages())[0] || (await browser.newPage());
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable', { maxTotalBufferSize: 100 * 1024 * 1024, maxResourceBufferSize: 10 * 1024 * 1024 });
  await cdp.send('Page.enable');
  if (keepDebug) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: keepDebug });

  const records = new Map(); // requestId -> { req, res, body }
  const order = [];

  cdp.on('Network.requestWillBeSent', function (e) {
    if (includeRe && !includeRe.test(e.request.url)) return;
    if (excludeRe && excludeRe.test(e.request.url)) return;
    const rec = {
      url: e.request.url, method: e.request.method, headers: e.request.headers,
      postData: e.request.postData, wallTime: e.wallTime, ts: e.timestamp,
      status: 0, statusText: '', resHeaders: {}, mimeType: '', body: '',
    };
    records.set(e.requestId, rec);
    order.push(e.requestId);
  });
  cdp.on('Network.responseReceived', function (e) {
    const rec = records.get(e.requestId);
    if (!rec) return;
    rec.status = e.response.status;
    rec.statusText = e.response.statusText || '';
    rec.resHeaders = e.response.headers || {};
    rec.mimeType = e.response.mimeType || '';
  });
  cdp.on('Network.loadingFinished', function (e) {
    const rec = records.get(e.requestId);
    if (!rec) return;
    if (noBody || maxBody <= 0) { rec.truncated = true; return; }
    // encodedDataLength 是压缩后大小，只是估算；真超了就不拉 body，避免几百 MB 的响应把内存/导出卡死
    if (e.encodedDataLength && e.encodedDataLength > maxBody * 4) {
      rec.body = '[body omitted: ' + e.encodedDataLength + ' bytes]';
      rec.truncated = true;
      return;
    }
    cdp.send('Network.getResponseBody', { requestId: e.requestId }).then(function (b) {
      var text = b.base64Encoded ? '[base64] ' + b.body : b.body;
      if (text.length > maxBody) {
        text = text.slice(0, maxBody) + '\n...[truncated, total ' + text.length + ' chars]';
        rec.truncated = true;
      }
      rec.body = text;
    }).catch(function () {});
  });

  if (opts.url) await page.goto(String(opts.url), { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(function () {});
  console.log('[har-capture] 开始抓包，操作页面即可。按 Ctrl+C 结束并写 HAR…');

  let stopped = false;
  async function stop() {
    if (stopped) return; stopped = true;
    try { await new Promise(function (r) { setTimeout(r, 800); }); } catch (e) {} // 等 getResponseBody 回来
    const entries = [];
    for (const id of order) {
      const r = records.get(id);
      if (!r || !r.url) continue;
      entries.push({
        startedDateTime: new Date((r.wallTime || (r.ts || 0)) * 1000).toISOString(),
        time: 0,
        request: {
          method: r.method, url: r.url, httpVersion: 'HTTP/1.1',
          headers: headersToHar(r.headers), queryString: [], cookies: [],
          headersSize: -1, bodySize: r.postData ? Buffer.byteLength(r.postData) : 0,
          _postData: r.postData || undefined,
        },
        response: {
          status: r.status, statusText: r.statusText, httpVersion: 'HTTP/1.1',
          headers: headersToHar(r.resHeaders), cookies: [],
          content: { size: r.body ? Buffer.byteLength(r.body) : 0, mimeType: r.mimeType, text: r.body || '', _truncated: r.truncated || undefined },
          redirectURL: (r.resHeaders && r.resHeaders.location) || '',
          headersSize: -1, bodySize: r.body ? Buffer.byteLength(r.body) : -1,
        },
        cache: {}, timings: { blocked: -1, dns: -1, connect: -1, send: 0, wait: 0, receive: 0, ssl: -1 },
      });
    }
    const har = { log: { version: '1.2', creator: { name: 'har-capture', version: '1.0' }, pages: [], entries: entries } };
    fs.writeFileSync(outFile, JSON.stringify(har, null, 2), 'utf8');
    console.log('\n[har-capture] 已写入: ' + outFile + '（' + entries.length + ' 条请求）');
    try { await browser.close(); } catch (e) {}
    process.exit(0);
  }

  process.on('SIGINT', stop);
  if (opts.seconds) setTimeout(stop, Number(opts.seconds) * 1000);
}

main().catch(function (e) { console.error('[har-capture] ERR: ' + (e && e.message ? e.message : e)); process.exit(1); });
