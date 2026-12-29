'use strict';
/**
 * BOSS直聘 常用只读接口（路径均来自 HAR 抓包 / 站点 JS）
 */
const http = require('./http');

// 推荐职位筛选条件（含 expectList：每个 expect 的 encryptId 就是 recommend job list 的 expectId）
function conditions(session) {
  return http.get(session, '/wapi/zpgeek/recommend/conditions.json');
}

// 推荐职位列表：/wapi/zpgeek/recommend/job/list.json
function recommendJobs(session, opts) {
  return http.get(session, '/wapi/zpgeek/recommend/job/list.json', {
    expectId: opts.expectId,
    pk: opts.pk || 'cpc_job_index_beijing',
    sortType: opts.sortType || 1, // 1=推荐排序, 2=最新
    page: opts.page || 1,
    salary: '', payType: '', degree: '', experience: '', stage: '', scale: '', districtCode: '', businessCode: '',
  });
}

// 搜索职位：/wapi/zpgeek/search/joblist.json（未在 HAR 中出现，但接口存在：无登录态返回 code=37 环境异常）
function searchJobs(session, opts) {
  return http.get(session, '/wapi/zpgeek/search/joblist.json', {
    query: opts.query,
    city: opts.city || '101010100',
    page: opts.page || 1,
    pageSize: opts.pageSize || 15,
  });
}

// 职位详情：/wapi/zpgeek/job/detail.json
function jobDetail(session, opts) {
  return http.get(session, '/wapi/zpgeek/job/detail.json', {
    securityId: opts.securityId,
    lid: opts.lid || '',
    sessionId: opts.sessionId || '',
  });
}

// 搜索热词
function hotwords(session, query) {
  return http.get(session, '/wapi/zpgeek/suggest/searchhotword.json', { historyQuery: query || '' });
}

// 当前账号状态
function accountStatus(session) {
  return http.get(session, '/wapi/zpuser/h5/account/getStatus');
}

module.exports = { conditions, recommendJobs, searchJobs, jobDetail, hotwords, accountStatus };
