'use strict';
/**
 * 登录态（session）读写 + cURL 导入
 * session 文件位置：~/.boss-cli/session.json
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const SESSION_DIR = path.join(os.homedir(), '.boss-cli');
const SESSION_FILE = path.join(SESSION_DIR, 'session.json');

function loadSession() {
  try {
    return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
  } catch (e) {
    return null;
  }
}

function saveSession(session) {
  fs.mkdirSync(SESSION_DIR, { recursive: true });
  fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), 'utf8');
  return SESSION_FILE;
}

function parseCookieString(str) {
  const out = [];
  String(str || '').split(';').forEach(function (part) {
    const i = part.indexOf('=');
    if (i < 0) return;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!name) return;
    out.push({ name: name, value: value, domain: '.zhipin.com', path: '/', secure: true, httpOnly: false });
  });
  return out;
}

function cookieHeader(session) {
  if (!session || !Array.isArray(session.cookies)) return '';
  return session.cookies.map(function (c) { return c.name + '=' + c.value; }).join('; ');
}

function findCookie(session, name) {
  if (!session || !Array.isArray(session.cookies)) return null;
  for (const c of session.cookies) if (c.name === name) return c.value;
  return null;
}

/**
 * 解析 Chrome DevTools 的 "Copy as cURL (bash)" 文本
 * 提取：url、cookie、token 等请求头
 */
function parseCurl(text) {
  if (!text || typeof text !== 'string') throw new Error('cURL 文本为空');
  // 续行处理（bash: \ + 换行；cmd: ^ + 换行）
  const s = text.replace(/\\\s*\r?\n/g, ' ').replace(/\^\s*\r?\n/g, ' ');

  let url = '';
  const mUrl = s.match(/curl\s+(?:'([^']+)'|"([^"]+)"|(\S+))/);
  if (mUrl) url = mUrl[1] || mUrl[2] || mUrl[3] || '';

  const headers = {};
  // -H 'x: y' 或 -H "x: y"
  const reH = /(?:-H|--header)\s+(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  let m;
  while ((m = reH.exec(s))) {
    const raw = (m[1] !== undefined ? m[1] : m[2]);
    const i = raw.indexOf(':');
    if (i < 0) continue;
    const k = raw.slice(0, i).trim().toLowerCase();
    const v = raw.slice(i + 1).trim();
    headers[k] = v;
  }
  // -b 'cookie' / --cookie
  const reB = /(?:-b|--cookie)\s+(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  while ((m = reB.exec(s))) {
    headers['cookie'] = headers['cookie'] ? headers['cookie'] + '; ' + (m[1] !== undefined ? m[1] : m[2]) : (m[1] !== undefined ? m[1] : m[2]);
  }

  let token = headers['token'] || '';
  if (token.indexOf('|') >= 0) token = token.split('|')[0];

  return {
    url: url,
    headers: headers,
    token: token,
    cookies: headers['cookie'] ? parseCookieString(headers['cookie']) : [],
  };
}

module.exports = {
  SESSION_FILE: SESSION_FILE,
  loadSession: loadSession,
  saveSession: saveSession,
  parseCurl: parseCurl,
  cookieHeader: cookieHeader,
  findCookie: findCookie,
};
