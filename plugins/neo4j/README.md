# neo4j · 关系图分析（可选插件）

- `kind: graph`（可选；不装时「技能图谱」用内置 SVG，HRBP 战略视角照常可用）
- 作用：把 `人 / 技能 / 项目 / 团队` 投影成图，用 Cypher 做关系分析
  - 节点：`SGPerson {id,name,unit,role}`、`SGSkill {id,name,cat}`、`SGProject {id,name,status}`、`SGTeam {id,name}`（全部带 `sg:true`，只清自己的节点，不动同库其它数据）
  - 关系：`(SGPerson)-[:HAS_SKILL {score}]->(SGSkill)`、`(SGPerson)-[:MEMBER_OF]->(SGTeam)`、
    `(SGPerson)-[:WORKS_ON]->(SGProject)`、`(SGProject)-[:REQUIRES {min}]->(SGSkill)`
- 配置（系统 → 插件 → Neo4j 关系图分析）：`uri`（http://host:7474）、`user`、`password`、`database`（默认 neo4j；同库有业务数据时填业务库名，如 `cloudsec`）
- 同步：`POST /api/neo4j/sync`（管理员）→ 走 Neo4j HTTP Transaction API `/db/neo4j/tx/commit`
- 内置降级：`GET /api/graph/relations` 返回同一份 `{nodes, links}`（前端直接用）
- 常用 Cypher 示例：
  ```cypher
  // 单点风险：某技能 ≥60 分只有 1 人
  MATCH (p:SGPerson)-[r:HAS_SKILL]->(s:SGSkill) WHERE r.score >= 60
  WITH s, collect(p.name) AS holders WHERE size(holders) = 1 RETURN s.name, holders;
  // 团队技能分布
  MATCH (t:SGTeam)<-[:MEMBER_OF]-(p:SGPerson)-[r:HAS_SKILL]->(s:SGSkill)
  RETURN t.name, s.name, avg(r.score) ORDER BY t.name;
  ```
