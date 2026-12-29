/**
 * 项目 → 技能需求 的 AI 拆解。
 * 优先走 Anthropic 兼容的 LLM 接口（环境变量 ANTHROPIC_BASE_URL/AUTH_TOKEN/MODEL），
 * 未配置或调用失败时降级为确定性关键词规则（mode=rule）。
 */

export const KEYWORD_HINTS = {
  SEC01: ["云安全架构", "整体框架", "架构设计", "技术选型"],
  SEC02: ["云安全平台", "云安全态势", "检查项", "基线", "合规"],
  SEC03: ["多云", "资产", "资源组", "资源管理单元", "归属"],
  SEC04: ["K8s", "Kubernetes", "容器", "集群", "容器安全"],
  SEC05: ["防火墙", "ACL", "流量", "网络"],
  SEC06: ["应急", "故障", "事件响应"],
  SEC07: ["渗透", "漏洞挖掘"],
  SEC08: ["代码审计", "代码安全"],
  BE01: ["Go", "Golang", "服务端"],
  BE02: ["PHP"],
  BE03: ["Rust"],
  BE04: ["Python", "脚本", "自动化工具"],
  BE05: ["数据库", "SQL", "MySQL", "PostgreSQL"],
  BE06: ["微服务", "gRPC", "接口设计"],
  FE01: ["Vue", "前端"],
  FE02: ["React"],
  QA01: ["自动化测试", "用例", "测试"],
  QA02: ["性能测试", "压测"],
  QA03: ["单元测试", "质量门禁", "代码评审", "质量目标"],
  OP01: ["CI/CD", "DevOps", "流水线", "部署"],
  OP02: ["Helm", "云原生部署", "容器化", "K8s"],
  OP03: ["交付", "客户支持", "实施", "定制化"],
  OP04: ["监控", "告警", "可观测"],
  PM01: ["需求", "产品", "评审"],
  PM02: ["项目管理", "进度", "计划"],
  GEN01: ["架构设计", "技术方案", "设计"],
  GEN02: ["分享", "带教", "导师", "培训"],
  GEN03: ["AI", "智能体", "大模型", "Agent", "Fabric"],
  GEN04: ["文档", "规范", "专利", "写作"],
};

export function ruleSuggest(project, skills) {
  const text = `${project.name || ""} ${project.description || ""}`.toLowerCase();
  const byId = new Map(skills.map((s) => [s.id, s]));
  const hits = [];
  for (const [sid, words] of Object.entries(KEYWORD_HINTS)) {
    if (!byId.has(sid)) continue;
    const matched = words.filter((w) => text.includes(w.toLowerCase()));
    if (matched.length) {
      const count = Math.min(matched.length, 3);
      hits.push({
        skill: sid,
        min: count >= 2 ? 3 : 2,
        count: 1,
        reason: `项目描述命中关键词：${matched.join("、")}`,
        confidence: Math.min(0.92, 0.55 + 0.15 * count),
      });
    }
  }
  hits.sort((a, b) => b.confidence - a.confidence);
  if (!hits.length) {
    const fallback = ["SEC01", "BE01", "QA01", "OP01", "GEN01"].filter((id) => byId.has(id));
    return fallback.map((sid) => ({
      skill: sid,
      min: 2,
      count: 1,
      reason: "未命中关键词，按通用研发岗位默认建议",
      confidence: 0.45,
    }));
  }
  return hits.slice(0, 8);
}

export function buildPrompt(project, skills) {
  const dict = skills.map((s) => `${s.id} | ${s.name} | ${s.cat} | ${s.def}`).join("\n");
  return `你是网络安全企业的人力资源技能分析助手。请把下面这个项目拆解为技能需求，只能从给定的技能词典里选择。

技能词典（id | 名称 | 类别 | 定义）：
${dict}

项目名称：${project.name}
项目状态：${project.status || ""}
项目描述：${project.description || "（无）"}

要求：
1. 只输出 JSON，不要任何解释文字。格式：{"suggestions":[{"skill":"SEC01","min":3,"count":1,"reason":"…","confidence":0.85}],"newSkills":[{"name":"…","cat":"云安全","reason":"…"}]}
2. suggestions 里的 skill 必须是技能词典里的 id；min 取 1-5；count 取 1-5；给出 3-8 条建议，按相关度从高到低排序。
3. reason 用一句话说明为什么需要这个技能（引用项目描述中的依据）。
4. 只输出项目真正需要的技能，不要凑数。
5. 如果项目确实需要词典里没有的能力，放到 newSkills（最多 3 条）：name 为新技能名，cat 为类别，reason 说明依据；不要与词典已有技能重复，拿不准就留空数组。`;
}

function extractText(payload) {
  if (!payload || !Array.isArray(payload.content)) return "";
  return payload.content
    .filter((b) => b && b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

export function parseJsonLoose(text) {
  if (!text) return null;
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/m, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function normalizeSuggestions(parsed, skills) {
  const list = Array.isArray(parsed) ? parsed : parsed && parsed.suggestions;
  if (!Array.isArray(list)) return [];
  const ids = new Set(skills.map((s) => s.id));
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const sid = String(raw.skill || "").toUpperCase();
    if (!ids.has(sid) || seen.has(sid)) continue;
    const min = Math.max(1, Math.min(5, Math.round(Number(raw.min) || 2)));
    const count = Math.max(1, Math.min(5, Math.round(Number(raw.count) || 1)));
    const rawConf = Number(raw.confidence);
    const confidence = Number.isFinite(rawConf) && rawConf > 0 ? Math.round(Math.max(0, Math.min(1, rawConf)) * 100) / 100 : null;
    out.push({
      skill: sid,
      min,
      count,
      reason: String(raw.reason || "").slice(0, 200),
      confidence,
    });
    seen.add(sid);
  }
  return out.sort((a, b) => (b.confidence ?? 0.6) - (a.confidence ?? 0.6)).slice(0, 8);
}

/** 词典外候选：AI 认为项目需要、但词典里没有的能力（不参与匹配，待 COE 审核） */
export function normalizeNewSkills(parsed, skills) {
  const list = Array.isArray(parsed) ? [] : parsed && parsed.newSkills;
  if (!Array.isArray(list)) return [];
  const existing = new Set(skills.map((s) => String(s.name || "").trim().toLowerCase()));
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const name = String(raw.name || "").trim().slice(0, 40);
    if (!name) continue;
    const low = name.toLowerCase();
    if (existing.has(low) || seen.has(low)) continue;
    seen.add(low);
    out.push({ name, cat: String(raw.cat || "通用能力").slice(0, 30), reason: String(raw.reason || "").slice(0, 200) });
  }
  return out.slice(0, 3);
}

/** 通用 Anthropic 兼容 LLM 调用：返回 { text, model }；未配置 / 被禁用返回 null */
export async function callLlm(llm, prompt, { maxTokens = 2000, timeoutMs = 60000 } = {}) {
  const cfg = llm || {};
  const token = cfg.apiKey || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY;
  const base = cfg.baseUrl || process.env.ANTHROPIC_BASE_URL;
  const model = cfg.model || process.env.ANTHROPIC_MODEL || "k2.6";
  if (process.env.SKILLGRAPH_AI_DISABLED === "1" || !token || !base) return null;
  const b = String(base).replace(/\/+$/, "");
  const url = b.endsWith("/v1") ? `${b}/messages` : `${b}/v1/messages`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": token, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`);
  const payload = await resp.json();
  return { text: extractText(payload), model };
}

export async function suggestProjectSkills({ project, skills, llm }, { timeoutMs = 45000 } = {}) {
  const cfg = llm || {};
  const token = cfg.apiKey || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY;
  const base = cfg.baseUrl || process.env.ANTHROPIC_BASE_URL;
  const model = cfg.model || process.env.ANTHROPIC_MODEL || "k2.6";

  if (process.env.SKILLGRAPH_AI_DISABLED === "1" || !token || !base) {
    return { mode: "rule", suggestions: ruleSuggest(project, skills), newSkillCandidates: [] };
  }

  try {
    const b = String(base).replace(/\/+$/, "");
    const url = b.endsWith("/v1") ? `${b}/messages` : `${b}/v1/messages`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": token,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1600,
        messages: [{ role: "user", content: buildPrompt(project, skills) }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`);
    const payload = await resp.json();
    const text = extractText(payload);
    const parsed = parseJsonLoose(text);
    const suggestions = normalizeSuggestions(parsed, skills);
    if (!suggestions.length) throw new Error("LLM 返回为空或格式不符合要求");
    return { mode: "llm", model, suggestions, newSkillCandidates: normalizeNewSkills(parsed, skills) };
  } catch (err) {
    return {
      mode: "rule",
      error: String(err && err.message ? err.message : err),
      suggestions: ruleSuggest(project, skills),
      newSkillCandidates: [],
    };
  }
}
