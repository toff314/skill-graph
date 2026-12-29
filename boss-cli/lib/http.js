'use strict';
/**
 * HTTP 层：按站点前端（main.js）的逻辑补齐请求头
 *  - cookie: session.cookies
 *  - token: window._PAGE.token.split("|")[0]
 *  - zp_token: Cookie "bst"
 *  - traceId: 生成 F- 开头的 26 位（与站点 generateBossTraceID 同构）
 */
const https = require('https');
const zlib = require('zlib');
const sessionLib = require('./session');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const TRACE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';

function generateTraceId() {
  let s = 'F-';
  for (let i = 0; i < 24; i++) {
    s += TRACE_ALPHABET[Math.floor(Math.random() * TRACE_ALPHABET.length)];
  }
  return s;
}

function request(session, opts) {
  return new Promise(function (resolve, reject) {
    const u = new URL(opts.url);
    const headers = {
      'accept': 'application/json, text/javascript, */*; q=0.01',
      'accept-language': 'zh-CN,zh;q=0.9',
      'accept-encoding': 'gzip, deflate, br',
      'cache-control': 'no-cache',
      'pragma': 'no-cache',
      'referer': opts.referer || 'https://www.zhipin.com/beijing/?seoRefer=index',
      'user-agent': UA,
      'x-requested-with': 'XMLHttpRequest',
      'traceid': generateTraceId(),
    };
    const cookie = sessionLib.cookieHeader(session);
    if (cookie) headers['cookie'] = cookie;
    if (session && session.token) headers['token'] = session.token;
    const bst = sessionLib.findCookie(session, 'bst');
    if (bst) headers['zp_token'] = bst;

    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      headers: headers,
      timeout: 30000,
    }, function (res) {
      const chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        let buf = Buffer.concat(chunks);
        const enc = String(res.headers['content-encoding'] || '').toLowerCase();
        try {
          if (enc === 'gzip') buf = zlib.gunzipSync(buf);
          else if (enc === 'deflate') buf = zlib.inflateSync(buf);
          else if (enc === 'br') buf = zlib.brotliDecompressSync(buf);
        } catch (e) { /* 保持原文 */ }
        const text = buf.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, text: text, json: json });
      });
    });
    req.on('timeout', function () { req.destroy(new Error('请求超时')); });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

function qs(obj) {
  return Object.keys(obj).filter(function (k) { return obj[k] !== undefined && obj[k] !== null; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]); }).join('&');
}

async function get(session, pathname, query) {
  const q = query ? qs(query) : '';
  const url = 'https://www.zhipin.com' + pathname + (q ? '?' + q : '');
  let res = await request(session, { url: url });
  // code=37 网关校验：用 zpData(seed/name/ts) 算 __zp_stoken__ 后重放一次
  if (res.json && res.json.code === 37 && res.json.zpData && res.json.zpData.seed) {
    try {
      const gateway = require('./gateway');
      await gateway.solveGateway(session, res.json.zpData);
      res = await request(session, { url: url });
    } catch (e) {
      console.error('[gateway] 求解 __zp_stoken__ 失败: ' + e.message);
    }
  }
  return res;
}

module.exports = { request, get, qs, generateTraceId, UA };
