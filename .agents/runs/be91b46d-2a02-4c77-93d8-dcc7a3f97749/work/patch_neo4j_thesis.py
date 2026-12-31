# -*- coding: utf-8 -*-
import io

base = r'D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs'

# ---------- 04 论文 ----------
p = base + r'\04-论文-数字人力资源管理优化方案.md'
s = io.open(p, encoding='utf-8').read()

reps = [
    (
        '7. **HRBP 战略视角与战略规划**：团队战力排行、技能缺口、单点风险、关系图（可选 Neo4j）与可跟踪的战略规划，',
        '7. **HRBP 战略视角与战略规划**：团队战力排行、技能缺口、单点风险、关系图（Neo4j 自动同步并内嵌展示）与可跟踪的战略规划，',
    ),
    (
        '| neo4j 关系图 | graph（可选） | 人—技能—项目—团队 图投影 | HRBP 关系分析、成长历程 | HRBP / 管理员 |',
        '| neo4j 关系图 | graph（可选） | 人—技能—项目—团队 图投影（101 节点 / 303 关系） | 战略视角页内嵌关系图；Neo4j 关系分析 | 安装并配置地址后数据变化自动同步（防抖 1.2 s）；HRBP / 管理员 |',
    ),
    (
        '![图 12 战略视角：团队战力排行、技能缺口、单点风险](screenshots/06-team-strategy.png)',
        '![图 12 战略视角：团队战力排行、技能缺口、单点风险与关系图（Neo4j 自动同步）](screenshots/06-team-strategy.png)',
    ),
    (
        '**（2）关系图。** `GET /api/graph/relations` 把"人—技能—项目—团队"投影为 101 个节点、303 条关系；安装了 Neo4j 插件时可一键同步（HTTP Transaction API），用 Cypher 做进一步的关系分析；未安装时使用内置图降级。这是"人力分析（People Analytics）"的图形化入口。',
        '**（2）关系图与 Neo4j 自动同步。** `GET /api/graph/relations` 把"人—技能—项目—团队"投影为 101 个节点（14 人、75 技能、6 项目、6 团队）、303 条关系（人—技能 233、项目—技能需求 37、人—团队 14、人—项目 19），在「战略视角」页底部以内嵌 SVG 关系图直接展示（图 12 下半部分，四色图例区分人/技能/项目/团队，卡片标题显示节点与关系数量，并提供「查看技能图谱 →」入口）。安装 neo4j 插件并配置地址后，关系图**自动同步并展示**：服务端在每次数据保存（防抖 1.2 s）及启动时，通过 Neo4j HTTP Transaction API（`/db/{database}/tx/commit`）把该关系全量重写为 SGPerson / SGSkill / SGProject / SGTeam 节点与 HAS_SKILL / REQUIRES / MEMBER_OF / WORKS_ON 四类关系（当前写入 cspm 库，最近一次 101 节点 / 303 关系，2026-12-30 19:16），无需手动点击；同步结果回写 `neo4jSync`，页面显示「已自动同步到 Neo4j：101 节点 / 303 关系（19:16）」，失败时显示错误原因并仍以内置关系数据降级渲染；每次自动同步以"系统"身份记一条 `neo4j.sync` 审计。Neo4j 侧可用 Cypher 做进一步的关系分析，这是"人力分析（People Analytics）"的图形化入口。',
    ),
    (
        '| 5 游戏化与 HRBP 战略 | 2027.06–08 | 等级/成就/任务/排行榜；战略视角；战略规划；Neo4j 可选 | 排行榜；2 个战略规划；1 次季度人才盘点 |',
        '| 5 游戏化与 HRBP 战略 | 2027.06–08 | 等级/成就/任务/排行榜；战略视角；战略规划；Neo4j 自动同步 | 排行榜；2 个战略规划；1 次季度人才盘点 |',
    ),
]
for a, b in reps:
    assert a in s, a[:60]
    s = s.replace(a, b)
io.open(p, 'w', encoding='utf-8').write(s)
print('04 ok')

# ---------- 01 贡献 ----------
p = base + r'\01-系统贡献与创新点.md'
s = io.open(p, encoding='utf-8').read()
a = '- 关系图：`GET /api/graph/relations`（101 节点 / 303 关系）+ 可选 `POST /api/neo4j/sync` 同步到 Neo4j。'
b = '- 关系图：`GET /api/graph/relations`（101 节点 / 303 关系，人—技能—项目—团队）内嵌在战略视角页；装 neo4j 插件并配地址后，数据变化（`store.save`，防抖 1.2 s）及启动时**自动同步**到 Neo4j（`/db/{database}/tx/commit`，SG 前缀节点 + 4 类关系），页面显示同步状态，`POST /api/neo4j/sync` 保留作手动触发。'
assert a in s
s = s.replace(a, b)
io.open(p, 'w', encoding='utf-8').write(s)
print('01 ok')

# ---------- 03 索引 ----------
p = base + r'\03-数据与截图索引.md'
s = io.open(p, encoding='utf-8').read()
a = '| 06 | `06-team-strategy.png` | 团队 → 战略视角 | 团队战力排行（7 行）、技能缺口 14 条、单点风险 17 条、关系图节点 101 / 关系 303 | 图 12 |'
b = '| 06 | `06-team-strategy.png` | 团队 → 战略视角 | 团队战力排行（7 行）、技能缺口 14 条、单点风险 17 条、关系图节点 101 / 关系 303（内嵌 SVG，含「已自动同步到 Neo4j：101 节点 / 303 关系（19:16）」状态与「查看技能图谱 →」入口） | 图 12 |'
assert a in s
s = s.replace(a, b)
io.open(p, 'w', encoding='utf-8').write(s)
print('03 ok')
