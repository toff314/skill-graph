let roleGetter = () => "admin";
export function setRoleGetter(fn) {
  roleGetter = fn;
}

export async function request(method, url, body) {
  const headers = { Accept: "application/json", "X-Role": roleGetter() };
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
  bootstrap: () => request("GET", "/api/bootstrap"),
  // skills
  createSkill: (body) => request("POST", "/api/skills", body),
  updateSkill: (id, body) => request("PUT", `/api/skills/${encodeURIComponent(id)}`, body),
  deleteSkill: (id) => request("DELETE", `/api/skills/${encodeURIComponent(id)}`),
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
  saveRiasec: (pid, body) => request("POST", `/api/people/${pid}/riasec`, body),
  updatePersonSkill: (pid, sid, body) => request("PUT", `/api/people/${pid}/skills/${sid}`, body),
  // staffing
  match: (projectId) => request("POST", "/api/staffing/match", { projectId }),
  updateRoleReqs: (rid, reqs) => request("PUT", `/api/roles/${encodeURIComponent(rid)}/reqs`, { reqs }),
  autoPick: (projectId, selected) => request("POST", "/api/staffing/auto", { projectId, selected }),
  // performance
  confirmSuggestion: (id) => request("POST", `/api/performance/suggestions/${id}/confirm`),
  rejectSuggestion: (id) => request("POST", `/api/performance/suggestions/${id}/reject`),
  addCheckin: (body) => request("POST", "/api/performance/checkins", body),
  saveRetro: (note) => request("PUT", "/api/performance/retro", { note }),
  // plugins
  setPlugins: (installed) => request("PUT", "/api/plugins", { installed }),
  savePluginConfig: (id, values) => request("PUT", `/api/plugins/${encodeURIComponent(id)}/config`, { values }),
  // export / import
  exportData: () => request("GET", "/api/export"),
  importData: (bundle) => request("POST", "/api/import", bundle),
  // admin
  reset: () => request("POST", "/api/admin/reset"),
};
