'use strict';
/**
 * 归一化输出：把 BOSS 原始接口数据转成给上游用的 JSON 模板结构
 * 模板字段说明见 schema/boss-jobs.schema.json / README.md
 */

function parseSalary(raw) {
  const out = { raw: raw || '', minK: null, maxK: null, months: null, currency: 'CNY', period: 'month' };
  if (!raw) return out;
  const s = String(raw);
  // 70-100K·15薪 / 70-100K / 10-20K·13薪
  let m = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*K\s*(?:[·\s]*(\d+)\s*薪)?/i.exec(s);
  if (m) {
    out.minK = Number(m[1]); out.maxK = Number(m[2]);
    if (m[3]) out.months = Number(m[3]);
    return out;
  }
  // 150-200元/天
  m = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*元\s*\/\s*天/.exec(s);
  if (m) { out.period = 'day'; out.minK = Number(m[1]); out.maxK = Number(m[2]); return out; }
  // 20-30元/时
  m = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*元\s*\/\s*(?:小?时|小时)/.exec(s);
  if (m) { out.period = 'hour'; out.minK = Number(m[1]); out.maxK = Number(m[2]); return out; }
  // 面议 / 其它就不解析
  return out;
}

function toArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) return v.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
  return [];
}

function normalizeJob(j, opts) {
  j = j || {};
  opts = opts || {};
  const fetchedAt = opts.fetchedAt || new Date().toISOString();
  const jobId = j.encryptJobId || j.encryptId || j.jobId || '';
  return {
    jobId: jobId,
    securityId: j.securityId || '',
    lid: j.lid || '',
    title: j.jobName || j.title || '',
    salary: parseSalary(j.salaryDesc || (j.salary && j.salary.raw) || ''),
    location: {
      cityCode: opts.cityCode || null,
      cityName: j.cityName || j.locationName || null,
      district: j.areaDistrict || null,
      businessDistrict: j.businessDistrict || null,
    },
    experience: j.jobExperience || j.experienceName || null,
    degree: j.jobDegree || j.degreeName || null,
    skills: toArray(j.skills),
    jobLabels: toArray(j.jobLabels),
    benefits: toArray(j.welfareList),
    description: j.postDescription || null,
    address: j.address || null,
    longitude: (j.longitude === undefined ? null : j.longitude),
    latitude: (j.latitude === undefined ? null : j.latitude),
    company: {
      id: j.encryptBrandId || null,
      name: j.brandName || j.companyName || '',
      industry: j.brandIndustry || null,
      scale: j.brandScaleName || null,
      stage: j.brandStageName || null,
      logo: j.brandLogo || null,
    },
    recruiter: {
      id: j.encryptBossId || null,
      name: j.bossName || j.name || '',
      title: j.bossTitle || null,
      online: (j.bossOnline === undefined ? null : !!j.bossOnline),
      avatar: j.bossAvatar || null,
    },
    extra: {
      iconWord: j.iconWord || '',
      expectId: (j.expectId === undefined ? null : j.expectId),
      jobType: (j.jobType === undefined ? null : j.jobType),
      proxyJob: (j.proxyJob === undefined ? null : j.proxyJob),
      goldHunter: (j.goldHunter === undefined ? null : j.goldHunter),
      bossCert: (j.bossCert === undefined ? null : j.bossCert),
      isShield: (j.isShield === undefined ? null : j.isShield),
      atsDirectPost: (j.atsDirectPost === undefined ? null : j.atsDirectPost),
    },
    url: jobId ? ('https://www.zhipin.com/job_detail/' + jobId + '.html') : '',
    source: opts.source || 'search',
    fetchedAt: fetchedAt,
  };
}

/**
 * 列表 → 顶层模板
 * query: { type:'search'|'recommend', keyword?, cityCode?, cityName?, page?, pageSize?, expectId? }
 */
function page(jobList, query, opts) {
  opts = opts || {};
  const fetchedAt = opts.fetchedAt || new Date().toISOString();
  const q = {};
  Object.keys(query || {}).forEach(function (k) { if (query[k] !== undefined) q[k] = query[k]; });
  const out = {
    schemaVersion: '1.0',
    source: 'boss.zhipin.com',
    capturedAt: fetchedAt,
    query: q,
    hasMore: !!opts.hasMore,
  };
  if (opts.total !== undefined) out.total = opts.total;
  out.jobs = (jobList || []).map(function (j) { return normalizeJob(j, Object.assign({}, opts, { fetchedAt: fetchedAt, cityCode: q.cityCode || null, source: q.type || opts.source || 'search' })); });
  return out;
}

/**
 * detail 接口的 zpData → 单个 job 的模板（尽量从 jobInfo / bossInfo / brandComInfo 里取）
 */
function fromDetail(zpData, opts) {
  zpData = zpData || {};
  const ji = zpData.jobInfo || {};
  const merged = Object.assign({}, ji, {
    securityId: zpData.securityId,
    lid: zpData.lid,
  });
  const job = normalizeJob(merged, opts);

  const bi = zpData.bossInfo || {};
  if (bi.name || bi.bossName) job.recruiter.name = bi.name || bi.bossName;
  if (bi.title || bi.bossTitle) job.recruiter.title = bi.title || bi.bossTitle;
  if (bi.avatar || bi.bossAvatar) job.recruiter.avatar = bi.avatar || bi.bossAvatar;
  if (bi.encryptBossId || bi.encryptUserId) job.recruiter.id = bi.encryptBossId || bi.encryptUserId;

  const bci = zpData.brandComInfo || {};
  if (bci.brandName || bci.name) job.company.name = bci.brandName || bci.name;
  if (bci.brandIndustry) job.company.industry = bci.brandIndustry;
  if (bci.brandScaleName) job.company.scale = bci.brandScaleName;
  if (bci.brandStageName) job.company.stage = bci.brandStageName;
  if (bci.brandLogo) job.company.logo = bci.brandLogo;
  if (bci.encryptBrandId) job.company.id = bci.encryptBrandId;

  return job;
}

module.exports = { parseSalary: parseSalary, normalizeJob: normalizeJob, page: page, fromDetail: fromDetail };
