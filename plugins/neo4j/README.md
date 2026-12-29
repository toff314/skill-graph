# neo4j · 关系图分析（可选插件）

- `kind: graph`（可选；不装时「技能图谱」用内置 SVG，HRBP 战略视角照常可用）
- 作用：把 `人 / 技能 / 项目 / 团队` 投影成图，用 Cypher 做关系分析
  - 节点：`Person {id,name,unit,role}`、`Skill {id,name,cat}`、`Project {id,name,status}`、`Team {id,name}`
  - 关系：`(Person)-[:HAS_SKILL {score}]->(Skill)`、`(Person)-[:MEMBER_OF]->(Team)`、
    `(Person)-[:WORKS_ON]->(Project)`、`(Project)-[:REQUIRES {min}]->(Skill)`
- 配置（系统 → 插件 → Neo4j 关系图分析）：`uri`（http://host:7474）、`user`、`password`
- 同步：`POST /api/neo4j/sync`（管理员）→ 走 Neo4j HTTP Transaction API `/db/neo4j/tx/commit`
- 内置降级：`GET /api/graph/relations` 返回同一份 `{nodes, links}`（前端直接用）
- 常用 Cypher 示例：
  ```cypher
  // 单点风险：某技能 ≥60 分只有 1 人
  MATCH (p:Person)-[r:HAS_SKILL]->(s:Skill) WHERE r.score >= 60
  WITH s, collect(p.name) AS holders WHERE size(holders) = 1 RETURN s.name, holders;
  // 团队技能分布
  MATCH (t:Team)<-[:MEMBER_OF]-(p:Person)-[r:HAS_SKILL]->(s:Skill)
  RETURN t.name, s.name, avg(r.score) ORDER BY t.name;
  ```
