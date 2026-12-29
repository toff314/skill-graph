/**
 * Neo4j 关系图（可选插件 neo4j）：
 *   - buildRelations(d)：人—技能—项目—团队 的节点/边（无 Neo4j 也能渲染 / 分析，降级）
 *   - syncNeo4j(d, cfg)：走 Neo4j HTTP Transaction API（/db/neo4j/tx/commit），不依赖 driver
 */
export function buildRelations(d) {
  const nodes = [];
  const links = [];
  const nodeIds = new Set();
  const addNode = (n) => {
    if (nodeIds.has(n.id)) return;
    nodeIds.add(n.id);
    nodes.push(n);
  };

  for (const s of d.skills || []) addNode({ id: `skill:${s.id}`, type: "skill", label: s.name, sid: s.id, cat: s.cat || "" });
  for (const p of d.people || []) {
    addNode({ id: `person:${p.id}`, type: "person", label: p.name, pid: p.id, unit: p.unit || "未分组", role: p.role || "" });
    const team = p.unit || "未分组";
    addNode({ id: `team:${team}`, type: "team", label: team, team });
    links.push({ from: `person:${p.id}`, to: `team:${team}`, type: "MEMBER_OF" });
    for (const [sid, e] of Object.entries(p.skills || {})) {
      links.push({ from: `person:${p.id}`, to: `skill:${sid}`, type: "HAS_SKILL", score: Number(e.score) || 0 });
    }
  }
  for (const pr of d.projects || []) {
    addNode({ id: `project:${pr.id}`, type: "project", label: pr.name, pid: pr.id, status: pr.status || "" });
    for (const n of pr.need || []) links.push({ from: `project:${pr.id}`, to: `skill:${n.skill}`, type: "REQUIRES", min: Number(n.min) || 1 });
    for (const pid of pr.team || []) links.push({ from: `person:${pid}`, to: `project:${pr.id}`, type: "WORKS_ON" });
  }
  return { nodes, links };
}

// 全部加 SG 前缀 + sg:true 标记，避免和同库里的业务数据碰撞（如 cloudsec 库的 CloudPolicy 等）
const NODE_LABELS = { person: "SGPerson", skill: "SGSkill", project: "SGProject", team: "SGTeam" };

export async function syncNeo4j(d, cfg = {}) {
  const uri = String(cfg.uri || "").replace(/\/+$/, "");
  if (!uri) throw new Error("未配置 Neo4j 地址（系统 → 插件 → Neo4j 关系图分析 → 配置）");
  const database = String(cfg.database || "neo4j");
  const rel = buildRelations(d);
  const statements = [{ statement: "MATCH (n) WHERE n.sg = true DETACH DELETE n" }];

  for (const [type, label] of Object.entries(NODE_LABELS)) {
    const list = rel.nodes.filter((n) => n.type === type);
    if (!list.length) continue;
    statements.push({
      statement: `UNWIND $rows AS row MERGE (n:${label} {id: row.id}) SET n += row.props, n.sg = true`,
      parameters: {
        rows: list.map((n) => ({
          id: n.id,
          props: {
            name: n.label || "",
            ...(n.cat ? { cat: n.cat } : {}),
            ...(n.unit ? { unit: n.unit } : {}),
            ...(n.role ? { role: n.role } : {}),
            ...(n.status ? { status: n.status } : {}),
          },
        })),
      },
    });
  }

  for (const type of ["HAS_SKILL", "WORKS_ON", "REQUIRES", "MEMBER_OF"]) {
    const list = rel.links.filter((l) => l.type === type);
    if (!list.length) continue;
    statements.push({
      statement: `UNWIND $rows AS row MATCH (a {id: row.from}), (b {id: row.to}) WHERE a.sg = true AND b.sg = true MERGE (a)-[r:${type}]->(b) SET r += row.props`,
      parameters: {
        rows: list.map((l) => ({
          from: l.from,
          to: l.to,
          props: { ...(l.score != null ? { score: l.score } : {}), ...(l.min != null ? { min: l.min } : {}) },
        })),
      },
    });
  }

  const auth = Buffer.from(`${cfg.user || "neo4j"}:${cfg.password || ""}`).toString("base64");
  const resp = await fetch(`${uri}/db/${encodeURIComponent(database)}/tx/commit`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Basic ${auth}` },
    body: JSON.stringify({ statements }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || (j && Array.isArray(j.errors) && j.errors.length)) {
    throw new Error(`Neo4j 写入失败：${(j && j.errors && j.errors[0] && j.errors[0].message) || "HTTP " + resp.status}`);
  }
  return { nodes: rel.nodes.length, links: rel.links.length, statements: statements.length };
}
