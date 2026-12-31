p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\03-数据与截图索引.md"
s = open(p, encoding="utf-8").read()
m = {
 "| 01 | `01-overview.png` | 概览 |": ("| 图 3 |", "| 图 15 |"),
 "| 02 | `02-profile-skill-tree.png` | 我的档案 → 技能档案（员工视角 袁兀） |": ("| 图 5 |", "| 图 5 |"),
}
# simpler: line-wise remap 论文图号 column per screenshot file
import re
remap = {"01-overview.png":"图 15","02-profile-skill-tree.png":"图 5","03-profile-interest.png":"图 A-1","04-team-heatmap.png":"图 A-6",
"05-team-graph.png":"图 A-2","06-team-strategy.png":"图 12","07-team-plan.png":"图 14","08-team-review.png":"图 A-3",
"09-staffing.png":"图 7","10-performance-goal.png":"图 8","11-performance-process.png":"图 9","12-performance-review.png":"图 10",
"13-performance-retro.png":"图 11","14-jobs.png":"图 6","15-jobs-jd.png":"图 A-5","16-jobs-dictionary.png":"图 3",
"17-jobs-grade.png":"图 A-4","18-system-plugins.png":"图 2","19-system-llm.png":"图 A-7","20-system-users.png":"图 A-8",
"21-system-org.png":"图 A-9","22-system-audit.png":"图 A-10"}
out = []
for line in s.splitlines():
    hit = None
    for k in remap:
        if ("`" + k + "`") in line: hit = k; break
    if hit and line.startswith("|"):
        cells = line.split("|")
        cells[-2] = " " + remap[hit] + " "
        line = "|".join(cells)
    out.append(line)
s = "\n".join(out)
s = s.replace("| `fig01-architecture.png` | SkillGraph 五层架构图（数据源插件层 → 数据层 → 领域层 → 应用层 → 用户层） | 图 1 |", "| `fig01-architecture.png` | SkillGraph 五层架构图（数据源插件层 → 数据层 → 领域层 → 应用层 → 用户层） | 图 1 |")
s = s.replace("| `fig02-level-distribution.png` | 14 名成员 75 项技能的能力等级分布（按类别堆叠） | 图 2 |", "| `fig02-level-distribution.png` | 14 名成员 75 项技能的能力等级分布（按类别堆叠） | 图 4 |")
s = s.replace("| `fig03-team-strength.png` | 团队战力排行（组织树聚合） | 图 18 |", "| `fig03-team-strength.png` | 团队战力排行（组织树聚合） | 图 13 |")
open(p, "w", encoding="utf-8").write(s)
print("index updated")
