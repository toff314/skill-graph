#!/usr/bin/env node
'use strict';
/**
 * boss-cli —— BOSS直聘信息获取 CLI
 *
 * 用法：
 *   node boss-cli.js login                  打开登录窗口（扫码/验证码），自动保存登录态
 *   node boss-cli.js import-curl [file]     从 Chrome DevTools 的 "Copy as cURL (bash)" 导入登录态
 *   node boss-cli.js status                 当前账号 / 登录态
 *   node boss-cli.js conditions             推荐筛选条件（含 expectList，可取 expectId）
 *   node boss-cli.js jobs [--page 1] [--sort 1|2] [--expectId xxx] [--json] [--template]
 *   node boss-cli.js search <关键词> [--city 101010100] [--page 1] [--json] [--template]
 *   node boss-cli.js detail <securityId> [--lid x] [--sessionId x] [--json] [--template]
 *     --json      输出 BOSS 原始接口结构
 *     --template  输出归一化模板（schema/boss-jobs.schema.json，给上游系统用）
 *   node boss-cli.js hotwords [--json]
 *   node boss-cli.js api <path> [--json]    调任意同站 GET API
 */
const fs = require('fs');
const path = require('path');

const sessionLib = require('./lib/session');
const api = require('./lib/api');
const http = require('./lib/http');
const normalize = require('./lib/normalize');

function parseArgs(argv) {
  const out = { _: [], opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) { out.opts[a.slice(2, eq)] = a.slice(eq + 1); }
      else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) { out.opts[key] = next; i++; }
        else out.opts[key] = true;
      }
    } else out._.push(a);
  }
  return out;
}

function printJson(x) { console.log(JSON.stringify(x, null, 2)); }

function fail(msg, resp) {
  console.error('✗ ' + msg);
  if (resp && resp.json) {
    console.error('  code=' + resp.json.code + ' message=' + (resp.json.message || ''));
    const c = resp.json.code;
    if (c === 7 || c === 10005) console.error('  → 登录态失效，请重新执行: node boss-cli.js login');
    else if (c === 37) console.error('  → 网关校验未通过（已尝试自动跑 security 校验仍失败），请重试或重新 login');
    else if (c === 17) console.error('  → 缺少必要参数');
  }
  process.exitCode = 1;
}

function requireSession() {
  const s = sessionLib.loadSession();
  if (!s) {
    console.error('✗ 还没有登录态。先运行: node boss-cli.js login   （或 import-curl）');
    process.exitCode = 1;
    return null;
  }
  return s;
}

function fmtJobs(jobList) {
  jobList.forEach(function (j, i) {
    console.log('');
    console.log((i + 1) + '. ' + j.jobName + '   ' + (j.salaryDesc || ''));
    console.log('   ' + [j.cityName, j.areaDistrict, j.businessDistrict].filter(Boolean).join('·')
      + ' | ' + [j.brandName, j.brandIndustry, j.brandScaleName, j.brandStageName].filter(Boolean).join(' | '));
    console.log('   ' + (j.jobLabels || [j.jobExperience, j.jobDegree].filter(Boolean)).join(' / ') + (j.skills ? ' / ' + j.skills : ''));
    if (j.bossName) console.log('   招聘者: ' + j.bossName + (j.bossTitle ? '（' + j.bossTitle + '）' : ''));
    console.log('   securityId: ' + j.securityId);
    if (j.lid) console.log('   lid: ' + j.lid);
    if (j.encryptJobId) console.log('   encryptJobId: ' + j.encryptJobId);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'help';
  const opts = args.opts;

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    const src = fs.readFileSync(__filename, 'utf8');
    const m = src.match(/\/\*\*[\s\S]*?\*\//);
    console.log(m ? m[0] : 'boss-cli');
    return;
  }

  if (cmd === 'login') {
    const { login } = require('./lib/login');
    const r = await login({ timeout: opts.timeout ? Number(opts.timeout) : 300 });
    const file = sessionLib.saveSession({ source: 'login', savedAt: new Date().toISOString(), token: r.token, cookies: r.cookies });
    console.log('✓ 登录成功，已保存登录态: ' + file);
    console.log('  cookies: ' + r.cookies.length + ' 个；token: ' + (r.token ? r.token.slice(0, 8) + '…' : '（未取到）'));
    return;
  }

  if (cmd === 'import-curl') {
    let text = '';
    if (args._[1]) text = fs.readFileSync(args._[1], 'utf8');
    else text = fs.readFileSync(0, 'utf8'); // stdin
    const parsed = sessionLib.parseCurl(text);
    if (!parsed.cookies.length) throw new Error('cURL 里没有找到 cookie（请用 Copy → Copy as cURL (bash)）');
    const file = sessionLib.saveSession({
      source: 'curl', savedAt: new Date().toISOString(), token: parsed.token,
      cookies: parsed.cookies,
      url: parsed.url,
    });
    console.log('✓ 已从 cURL 导入登录态: ' + file);
    console.log('  cookies: ' + parsed.cookies.map(function (c) { return c.name; }).join(', '));
    console.log('  token: ' + (parsed.token || '（无）'));
    return;
  }

  const session = requireSession();
  if (!session) return;

  if (cmd === 'status') {
    const r = await api.accountStatus(session);
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) { console.log('✓ 登录态有效'); printJson(r.json.zpData); }
    else fail('账号状态获取失败', r);
    return;
  }

  if (cmd === 'conditions') {
    const r = await api.conditions(session);
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) {
      const d = r.json.zpData || {};
      console.log('期望（expectList）:');
      (d.expectList || []).forEach(function (e, i) {
        console.log('  ' + (i + 1) + '. ' + (e.locationName || '') + ' ' + (e.positionName || '') + ' ' + (e.salary || '')
          + '  expectId=' + e.encryptId);
      });
      console.log('\n其他筛选字典: ' + Object.keys(d).filter(function (k) { return Array.isArray(d[k]); }).join(', '));
    } else fail('conditions 获取失败', r);
    return;
  }

  if (cmd === 'jobs') {
    let expectId = opts.expectId;
    if (!expectId) {
      const c = await api.conditions(session);
      if (c.json && c.json.code === 0) {
        const list = (c.json.zpData && c.json.zpData.expectList) || [];
        if (list.length) { expectId = list[0].encryptId; console.log('[jobs] 使用 expectList[0]: ' + list[0].locationName + ' ' + list[0].positionName + ' -> ' + expectId); }
      }
      if (!expectId) { fail('拿不到 expectId（conditions 失败），可手动传 --expectId', c); return; }
    }
    const r = await api.recommendJobs(session, { expectId: expectId, pk: opts.pk, sortType: Number(opts.sort || 1), page: Number(opts.page || 1) });
    if (opts.template) {
      if (r.json && r.json.code === 0) {
        const d = r.json.zpData || {};
        const pageNo = Number(opts.page || 1), pageSize = d.pageSize || 15;
        const total = (d.totalCount === undefined ? undefined : d.totalCount);
        printJson(normalize.page(d.jobList || [], { type: 'recommend', expectId: expectId, page: pageNo, pageSize: pageSize }, {
          source: 'recommend',
          total: total,
          hasMore: total !== undefined ? pageNo * pageSize < total : !!d.hasMore,
        }));
      } else fail('推荐职位获取失败', r);
      return;
    }
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) {
      const d = r.json.zpData || {};
      console.log('推荐职位: ' + (d.jobList || []).length + ' 条 | pageSize=' + d.pageSize + ' | sessionId=' + d.sessionId, '\n');
      fmtJobs(d.jobList || []);
    } else fail('推荐职位获取失败', r);
    return;
  }

  if (cmd === 'search') {
    const query = args._[1];
    if (!query) { console.error('用法: node boss-cli.js search <关键词> [--city 101010100] [--page 1]'); process.exitCode = 1; return; }
    const pageNo = Number(opts.page || 1), pageSize = Number(opts.pageSize || 15);
    const r = await api.searchJobs(session, { query: query, city: opts.city, page: pageNo, pageSize: pageSize });
    if (opts.template) {
      if (r.json && r.json.code === 0) {
        const d = r.json.zpData || {};
        const list = d.jobList || d.jobListInfo || [];
        printJson(normalize.page(list, { type: 'search', keyword: query, cityCode: opts.city || '101010100', page: pageNo, pageSize: pageSize }, { source: 'search', hasMore: !!d.hasMore }));
      } else fail('搜索失败', r);
      return;
    }
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) {
      const d = r.json.zpData || {};
      const list = d.jobList || d.jobListInfo || [];
      console.log('搜索「' + query + '」: ' + list.length + ' 条 | 还有下一页: ' + (d.hasMore ? '是' : '否'), '\n');
      fmtJobs(list);
    } else fail('搜索失败', r);
    return;
  }

  if (cmd === 'detail') {
    const securityId = args._[1];
    if (!securityId) { console.error('用法: node boss-cli.js detail <securityId> [--lid x] [--sessionId x]'); process.exitCode = 1; return; }
    const r = await api.jobDetail(session, { securityId: securityId, lid: opts.lid, sessionId: opts.sessionId });
    if (opts.template) {
      if (r.json && r.json.code === 0) printJson(normalize.fromDetail(r.json.zpData || {}, { source: 'detail' }));
      else fail('职位详情获取失败', r);
      return;
    }
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) printJson(r.json.zpData || r.json);
    else fail('职位详情获取失败', r);
    return;
  }

  if (cmd === 'hotwords') {
    const r = await api.hotwords(session, args._[1] || '');
    if (opts.json) return printJson(r.json || r.text);
    if (r.json && r.json.code === 0) printJson(r.json.zpData || r.json);
    else fail('热词获取失败', r);
    return;
  }

  if (cmd === 'api') {
    const p = args._[1];
    if (!p) { console.error('用法: node boss-cli.js api <path>'); process.exitCode = 1; return; }
    const r = await http.get(session, p.startsWith('/') ? p : '/' + p);
    printJson(r.json || r.text);
    return;
  }

  console.error('未知命令: ' + cmd + '\n  用 node boss-cli.js help 查看用法');
  process.exitCode = 1;
}

main().catch(function (e) {
  console.error('✗ ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
});
