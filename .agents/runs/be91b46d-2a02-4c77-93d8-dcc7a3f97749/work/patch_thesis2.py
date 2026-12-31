# -*- coding: utf-8 -*-
"""校准论文（04）数字 + 补 O*NET 基准（V2）内容。逐条替换并断言命中次数。"""
import io, sys

P = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = io.open(P, encoding="utf-8").read()


def rep(old, new, n=1):
    global s
    c = s.count(old)
    if c != n:
        print("!! count", c, "expected", n, "for:", old[:80].replace("\n", "\\n"))
        sys.exit(1)
    s = s.replace(old, new)
    print("ok:", old[:60].replace("\n", "\\n"))


# 1) 表 6 onet 行
rep("| onet O\\*NET 31.1 | reference | 8 张离线表（职业/技能/知识/任务/工作活动/兴趣类型等） | 技能 refs 锚点、RIASEC 兴趣测评、岗位匹配 | 全员（基准） |",
    "| onet O\\*NET 31.1 | reference | 8 张离线表（职业/技能/知识/任务/工作活动/兴趣类型等，1,016 个职业） | 技能 refs 锚点、岗位基线对照、RIASEC 兴趣测评、岗位匹配 | 全员（基准） |")

# 2) §5.3 锚点段
rep("另有 5 条技能通过 O*NET 锚点关联到职业标准（如 SK41 云安全 → `15-1212 Information Security Analysts`）——",
    "另有 O*NET 锚点把技能关联到职业标准（如 SK41 云安全 → `15-1212 Information Security Analysts`）：O*NET 31.1 离线库接入运行时后，系统按\"技术工具同名 + 中文要素词表\"两条规则实时算出 109 条锚点候选，COE 逐条确认后写入 `skill.refs`（当前已确认 45 条、18 项技能共 50 条 O*NET refs，剩余 64 条候选待评审，见 §5.5.2）——")

# 3) §5.5 岗位矩阵段
rep("例如后端开发要求 Go≥L3、MySQL≥L2、PostgreSQL≥L2、Redis≥L2、gRPC≥L2、Rust≥L2、微服务≥L2、云安全≥L2、技术方案≥L2、Git≥L1；安全研究要求云安全≥L3、云原生安全架构≥L2、IAM≥L2 等 12 项。当前 6 个岗位的矩阵达标率分别为：安全研究 77.8%、测试 75.0%、前端 92.9%、后端 80.0%、运维/交付 77.3%、产品/项目管理 83.3%，一目了然地看到缺口（图 6）。",
    "例如后端开发要求 Go≥L3、MySQL≥L2、PostgreSQL≥L2、Redis≥L2、gRPC≥L2、Rust≥L2、微服务≥L2、云安全≥L2、技术方案≥L2、Git≥L2、需求分析≥L3（共 11 项，其中 Git 与需求分析为 O*NET 岗位基线合入，见 §5.5.2）；安全研究要求云安全≥L3、云原生安全架构≥L2、IAM≥L2 等 12 项。当前 6 个岗位的矩阵达标率分别为：安全研究 77.8%、测试 75.0%、前端 85.7%、后端 69.7%、运维/交付 77.3%、产品/项目管理 83.3%，一目了然地看到缺口（图 6）。")

# 4) 新增 §5.5.2
NEW = """### 5.5.2 O*NET 岗位基线：职业标准侧的校准

与 JD 的"市场侧"校准互补，方案把 O*NET 作为"职业标准侧"的校准（图 A-10、图 A-11）。系统为 6 类岗位静态映射 6 个 O*NET-SOC 职业（安全研究→15-1212.00 Information Security Analysts、测试→15-1253.00、前端→15-1254.00、后端→15-1252.00、运维/交付→15-1244.00、产品/项目管理→15-1299.09）。在「职位与技能 → O*NET 基准」页里，每个岗位列出该职业的 O*NET 要素（技能、知识要素取 Importance≥3.5，技术工具取 Hot Technology / In Demand 标记），并换算成我方 L1–L5：技能 / 知识按 `L = clamp(1, 5, round(Level/7×5))`，技术工具按经验规则（Hot 且 In Demand → L2，其一 → L1）。

**锚点候选 → COE 确认。** O*NET 要素要与我方技能对齐才可比：规则候选来自两条规则——"技术工具同名"（O*NET 的 Workplace Example 与技能名 / 别名相同，如 Go↔Golang、Docker↔容器）与中文要素词表（需求分析↔Systems Analysis、技术方案↔Technology Design、网络诊断↔Troubleshooting、产品设计↔Design、项目管理↔Management of Personnel Resources），当前实时算出 109 条候选。COE 在「技能锚点候选」页逐条确认后写入 `db.onetAlign` 与 `skill.refs`（同一 `skillId|soc|element|kind` 幂等，不重复写）；当前已确认 45 条（5 个中文要素 × 6 岗位 = 30 条 + 岗位矩阵内已有技能的同名技术工具 15 条），剩余 64 条候选待评审。

**基线对照与一键合入。** 「岗位基线」页把 O*NET 要素、基线等级与我方 `roleReqs` 逐项对比：我方没有的记"新增"、低于基线的记"提升"、已达标的记"已满足"（同一技能被多个要素对齐时取基线最大的一条）；COE 勾选后"一键合入"，合入遵循"只升不降"（`roleReqs = max(我方, 基线)`）。两个动作各记一条审计（`onet.anchor.confirm` / `onet.baseline.apply`）。当前 6 个岗位的基线对照共得出 6 条差异，其中测试 Linux L1→L2、前端 Git L1→L2、后端 Git L1→L2 与后端需求分析 新增 L3 已合入（后端岗位矩阵 10 项 → 11 项，6 个岗位合计 55 项）；运维/交付的"网络诊断 L3""需求分析 L3"2 条差异待评审。

"""
rep("### 5.6 绩效闭环四阶段与天赋树", NEW + "### 5.6 绩效闭环四阶段与天赋树")

# 5) §5.10 插件驱动
rep('没装 `onet` 就看不到"职业兴趣测评"——界面不出现用不上的东西。',
    '没装 `onet` 就看不到"职业兴趣测评"与"O*NET 基准"——界面不出现用不上的东西。')

# 6) §5.8(2) neo4j 时间
rep("最近一次 101 节点 / 303 关系，2026-12-31 11:34", "最近一次 101 节点 / 303 关系，2026-12-31 11:45")
rep("303 关系（11:34）", "303 关系（11:45）")

# 7) §7.1 达标率区间
rep("岗位矩阵达标率（当前 75.0%–92.9%）", "岗位矩阵达标率（当前 69.7%–85.7%）")

# 8) §7.3 表 13
rep("| 技能词典 | 75 项，7 类；61 项已认证；5 条 O\\*NET 锚点 |",
    "| 技能词典 | 75 项，7 类；61 项已认证；50 条 O\\*NET 锚点（18 项技能） |\n| O\\*NET 基准 | 1,016 个职业 / 31,850 技能要素 / 30,030 知识要素 / 31,821 技术工具 / 18,838 任务；6 个岗位→SOC 映射；已确认锚点 45 条（候选 64 条）；岗位基线差异 6 条，已合入 4 条（提升 3、新增 1） |")
rep("| 战略 | 7 个有人的团队节点；缺口 14 条；单点风险 17 个；2 个战略规划 |",
    "| 战略 | 7 个有人的团队节点；缺口 15 条；单点风险 17 个；2 个战略规划 |")
rep("| 审计 | 110 条 |", "| 审计 | 160 条 |")

# 9) 附录 A
rep("![图 A-9 系统→审计日志（110 条）](screenshots/22-system-audit.png)",
    "![图 A-9 系统→审计日志（160 条）](screenshots/22-system-audit.png)\n\n![图 A-10 O*NET 岗位基线：O*NET 要素 vs 我方岗位技能矩阵（运维/交付，2 条差异待合入）](screenshots/23-jobs-onet-baseline.png)\n\n![图 A-11 技能锚点候选（64 条候选）与已确认锚点（45 条）](screenshots/24-jobs-onet-anchors.png)")

io.open(P, "w", encoding="utf-8").write(s)
print("written", len(s))
