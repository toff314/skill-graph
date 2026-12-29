/**
 * 用 BOSS 登录态（store.data.bossSession）直接按关键词搜 JD：
 *   GET /wapi/zpgeek/search/joblist.json?query=&city=&page=&pageSize=
 *   GET /wapi/zpgeek/job/detail.json?securityId=&lid= → postDescription（详情）
 * 请求头和 boss-cli/lib/http.js 一致（cookie / token / zp_token / traceid）。
 * code=37 环境异常时调用 solveBossGateway 浏览器解 __zp_stoken__ 后重放。
 */
import { solveBossGateway } from "./bosslogin.js";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const TRACE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function traceId() {
  let s = "F-";
  for (let i = 0; i < 24; i++) s += TRACE_ALPHABET[Math.floor(Math.random() * TRACE_ALPHABET.length)];
  return s;
}

function headersFor(session) {
  const cookies = (session.cookies || []).map((c) => `${c.name}=${c.value}`).join("; ");
  const bst = (session.cookies || []).find((c) => c.name === "bst");
  const h = {
    accept: "application/json, text/javascript, */*; q=0.01",
    "accept-language": "zh-CN,zh;q=0.9",
    "cache-control": "no-cache",
    pragma: "no-cache",
    referer: "https://www.zhipin.com/web/geek/job",
    "user-agent": UA,
    "x-requested-with": "XMLHttpRequest",
    traceid: traceId(),
  };
  if (cookies) h.cookie = cookies;
  if (session.token) h.token = session.token;
  if (bst) h.zp_token = bst.value;
  return h;
}

async function bossGetRaw(session, pathname, params) {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  const resp = await fetch(`https://www.zhipin.com${pathname}${qs ? "?" + qs : ""}`, {
    headers: headersFor(session),
    signal: AbortSignal.timeout(30000),
  });
  return resp.json();
}

async function bossGet(session, pathname, params) {
  let json = await bossGetRaw(session, pathname, params);
  // code=37 环境异常：缺/过期 __zp_stoken__；照 boss-cli/lib/http.js 的逻辑用浏览器解一下再重放（最多解 2 次）
  for (let i = 0; i < 2 && json && json.code === 37 && json.zpData && json.zpData.seed; i++) {
    console.log(`[boss-jd] ${pathname} code=37 → 网关校验（第 ${i + 1} 次）…`);
    try {
      session.cookies = await solveBossGateway(session, json.zpData);
    } catch (e) {
      throw new Error(`BOSS ${pathname} code=37 环境异常，网关校验失败：${e.message}`);
    }
    json = await bossGetRaw(session, pathname, params);
  }
  if (!json || json.code !== 0) throw new Error(`BOSS ${pathname} code=${json && json.code} ${(json && json.message) || ""}`);
  return json.zpData || {};
}

/** 按关键词搜公司（BOSS 联想接口 autocomplete/company.json）：返回 [{ code, name }] */
export async function searchBossCompanies(session, { keyword, limit = 20 } = {}) {
  const data = await bossGet(session, "/wapi/zpgeek/autocomplete/company.json", { query: keyword });
  const list = Array.isArray(data.data) ? data.data : [];
  return list
    .slice(0, limit)
    .map((x) => ({ code: String((x && x.code) || ""), name: String((x && x.name) || "").trim() }))
    .filter((x) => x.name);
}

function toSkills(v) {
  return String(v || "")
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** 按关键词搜 JD → 归一化记录（和 POST /api/jd/import 的 job 结构一致）；默认取前 10 条详情补 description */
export async function searchBossJd(session, { keyword, city = "101010100", page = 1, pageSize = 15, detail = true } = {}) {
  const data = await bossGet(session, "/wapi/zpgeek/search/joblist.json", { query: keyword, city, page, pageSize });
  const list = data.jobList || [];
  const out = [];
  for (const j of list) {
    out.push({
      item: {
        jobId: j.encryptJobId || j.encryptId || j.jobId || "",
        title: j.jobName || "",
        company: j.brandName || "",
        city: j.cityName || "",
        salary: j.salaryDesc || "",
        experience: j.jobExperience || "",
        degree: j.jobDegree || "",
        skills: toSkills(j.skills),
        description: "",
        url: j.encryptJobId ? `https://www.zhipin.com/job_detail/${j.encryptJobId}.html` : "",
        fetchedAt: new Date().toISOString(),
      },
      securityId: j.securityId || "",
      lid: j.lid || "",
    });
  }
  if (detail) {
    for (const it of out.slice(0, 10)) {
      if (!it.securityId) continue;
      try {
        const d = await bossGet(session, "/wapi/zpgeek/job/detail.json", { securityId: it.securityId, lid: it.lid });
        const desc = d.jobInfo && d.jobInfo.postDescription;
        if (desc) it.item.description = String(desc).slice(0, 4000);
      } catch {
        /* 详情失败不影响列表 */
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return out.map((x) => x.item);
}
