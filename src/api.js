let tokenGetter = () => "";
export function setTokenGetter(fn) {
  tokenGetter = fn;
}

export async function request(method, url, body) {
  const headers = { Accept: "application/json" };
  const token = tokenGetter();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const resp = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    /* ignore */
  }
  if (!resp.ok || !payload || payload.ok === false) {
    const err = new Error((payload && payload.error && payload.error.message) || `请求失败（HTTP ${resp.status}）`);
    err.status = resp.status;
    err.code = payload && payload.error && payload.error.code;
    throw err;
  }
  return payload.data;
}

export const api = {
  // auth
  users: (all) => request("GET", all ? "/api/users?all=1" : "/api/users"),
  updateUser: (id, body) => request("PUT", `/api/users/${encodeURIComponent(id)}`, body),
  archiveUser: (id) => request("POST", `/api/users/${encodeURIComponent(id)}/archive`),
  unarchiveUser: (id) => request("POST", `/api/users/${encodeURIComponent(id)}/unarchive`),
  login: (username, password) => request("POST", "/api/auth/login", { username, password }),
  register: (username, password) => request("POST", "/api/auth/register", { username, password }),
  logout: () => request("POST", "/api/auth/logout"),
  me: () => request("GET", "/api/auth/me"),
  onboarding: (body) => request("POST", "/api/onboarding", body),
  bootstrap: () => request("GET", "/api/bootstrap"),
  // skills
  createSkill: (body) => request("POST", "/api/skills", body),
  // 组织架构树
  createOrg: (body) => request("POST", "/api/orgs", body),
  updateOrg: (id, body) => request("PUT", `/api/orgs/${encodeURIComponent(id)}`, body),
  deleteOrg: (id) => request("DELETE", `/api/orgs/${encodeURIComponent(id)}`),
  syncOrgsTengyun: (body) => request("POST", "/api/orgs/sync-tengyun", body || {}),
  updateSkill: (id, body) => request("PUT", `/api/skills/${encodeURIComponent(id)}`, body),
  deleteSkill: (id) => request("DELETE", `/api/skills/${encodeURIComponent(id)}`),
  dedupeSkills: () => request("POST", "/api/skills/dedupe"),
  mergeSkills: (keepId, dropIds) => request("POST", "/api/skills/merge", { keepId, dropIds }),
  standardizeSkills: () => request("POST", "/api/skills/standardize"),
  verifySkill: (id) => request("POST", `/api/skills/${encodeURIComponent(id)}/verify`),
  // projects
  createProject: (body) => request("POST", "/api/projects", body),
  updateProject: (id, body) => request("PUT", `/api/projects/${encodeURIComponent(id)}`, body),
  deleteProject: (id) => request("DELETE", `/api/projects/${encodeURIComponent(id)}`),
  updateNeeds: (id, need) => request("PUT", `/api/projects/${encodeURIComponent(id)}/needs`, { need }),
  updateTeam: (id, team) => request("PUT", `/api/projects/${encodeURIComponent(id)}/team`, { team }),
  aiSuggest: (id) => request("POST", `/api/projects/${encodeURIComponent(id)}/ai-suggest`),
  // skill candidates
  addSkillCandidate: (body) => request("POST", "/api/skill-candidates", body),
  approveSkillCandidate: (id, body) => request("POST", `/api/skill-candidates/${encodeURIComponent(id)}/approve`, body),
  rejectSkillCandidate: (id) => request("POST", `/api/skill-candidates/${encodeURIComponent(id)}/reject`),
  // people
  createPerson: (body) => request("POST", "/api/people", body),
  updatePerson: (id, body) => request("PUT", `/api/people/${encodeURIComponent(id)}`, body),
  reanalyzeResume: (id, body) => request("POST", `/api/people/${encodeURIComponent(id)}/resume`, body),
  saveInterest: (body) => request("POST", "/api/interest/result", body),
  updatePersonSkill: (pid, sid, body) => request("PUT", `/api/people/${pid}/skills/${sid}`, body),
  rateSkill: (pid, sid, body) => request("POST", `/api/people/${pid}/skills/${sid}/rate`, body),
  saveAspiration: (pid, sid, body) => request("POST", `/api/people/${encodeURIComponent(pid)}/aspirations`, { skill: sid, ...body }),
  confirmSkill: (pid, sid) => request("POST", `/api/people/${pid}/skills/${sid}/confirm`),
  rejectSkill: (pid, sid) => request("POST", `/api/people/${pid}/skills/${sid}/reject`),
  pendingReviews: () => request("GET", "/api/reviews/pending"),
  // Boss 战（项目 = 打 Boss）
  bossStats: (id) => request("GET", `/api/projects/${encodeURIComponent(id)}/boss`),
  finishBoss: (id) => request("POST", `/api/projects/${encodeURIComponent(id)}/boss/finish`),
  // HRBP 战略视角 / 战略规划
  teamStrategy: () => request("GET", "/api/team/strategy"),
  strategyPlans: () => request("GET", "/api/strategy/plans"),
  strategySuggest: (org) => request("GET", org ? `/api/strategy/suggest?org=${encodeURIComponent(org)}` : "/api/strategy/suggest"),
  createStrategyPlan: (body) => request("POST", "/api/strategy/plans", body),
  updateStrategyPlan: (id, body) => request("PUT", `/api/strategy/plans/${encodeURIComponent(id)}`, body),
  deleteStrategyPlan: (id) => request("DELETE", `/api/strategy/plans/${encodeURIComponent(id)}`),
  // 成长历程（scoreHistory + xpEvents）
  growth: (pid) => request("GET", `/api/people/${encodeURIComponent(pid)}/growth`),
  // 游戏化面板（玩家等级 / 成就 / 任务）+ 排行榜
  game: (pid) => request("GET", `/api/people/${encodeURIComponent(pid)}/game`),
  leaderboard: (org) => request("GET", org ? `/api/leaderboard?org=${encodeURIComponent(org)}` : "/api/leaderboard"),
  // 关系图（内置降级） + Neo4j 同步
  graphRelations: () => request("GET", "/api/graph/relations"),
  neo4jSync: () => request("POST", "/api/neo4j/sync"),
  // staffing
  match: (projectId) => request("POST", "/api/staffing/match", { projectId }),
  updateRoleReqs: (rid, reqs) => request("PUT", `/api/roles/${encodeURIComponent(rid)}/reqs`, { reqs }),
  createRole: (body) => request("POST", "/api/roles", body),
  autoPick: (projectId, selected) => request("POST", "/api/staffing/auto", { projectId, selected }),
  // performance
  confirmSuggestion: (id) => request("POST", `/api/performance/suggestions/${id}/confirm`),
  rejectSuggestion: (id) => request("POST", `/api/performance/suggestions/${id}/reject`),
  addCheckin: (body) => request("POST", "/api/performance/checkins", body),
  saveRetro: (note) => request("PUT", "/api/performance/retro", { note }),
  addPerfFeedback: (body) => request("POST", "/api/performance/feedback", body),
  // plugins
  setPlugins: (installed) => request("PUT", "/api/plugins", { installed }),
  installPlugin: (id) => request("POST", `/api/plugins/${encodeURIComponent(id)}/install`),
  savePluginConfig: (id, values) => request("PUT", `/api/plugins/${encodeURIComponent(id)}/config`, { values }),
  // jd（BOSS 直聘招聘 JD → 词典/岗位）
  bossJdSearch: (body) => request("POST", "/api/boss/jd/search", body),
  bossCompanySearch: (body) => request("POST", "/api/boss/company/search", body),
  analyzeJd: () => request("POST", "/api/jd/analyze"),
  applyJd: (analysis) => request("POST", "/api/jd/apply", analysis ? { analysis } : {}),
  jdBenchmark: (body) => request("POST", "/api/jd/benchmark", body),
  // O*NET 基准（V2：岗位基线 + 技能锚点）
  onetOverview: () => request("GET", "/api/onet/overview"),
  onetBaseline: (roleId) => request("GET", `/api/onet/baseline/${encodeURIComponent(roleId)}`),
  onetApplyBaseline: (roleId, skillIds) => request("POST", `/api/onet/baseline/${encodeURIComponent(roleId)}/apply`, { skillIds }),
  onetAnchors: () => request("GET", "/api/onet/anchors"),
  onetConfirmAnchor: (body) => request("POST", "/api/onet/anchors/confirm", body),
  // 我的采集凭据（每人填自己的 token）
  saveCreds: (body) => request("PUT", "/api/me/creds", body),
  // BOSS 扫码登录
  bossQrStart: () => request("POST", "/api/boss/qr"),
  bossQrStatus: () => request("GET", "/api/boss/qr/status"),
  bossQrCancel: () => request("POST", "/api/boss/qr/cancel"),
  bossSmsSend: (phone) => request("POST", "/api/boss/sms/send", { phone }),
  bossSmsVerify: (code) => request("POST", "/api/boss/sms/verify", { code }),
  // settings
  saveLlm: (body) => request("PUT", "/api/settings/llm", body),
  // export / import
  exportData: () => request("GET", "/api/export"),
  importData: (bundle) => request("POST", "/api/import", bundle),
  // admin
  reset: () => request("POST", "/api/admin/reset"),
};
