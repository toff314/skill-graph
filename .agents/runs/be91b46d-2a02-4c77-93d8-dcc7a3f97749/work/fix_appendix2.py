p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
items = [
 ("图 A-1 职业兴趣测评（RIASEC，结果代码 SAE）", "screenshots/03-profile-interest.png"),
 ("图 A-2 技能图谱（人—技能—项目关系）", "screenshots/05-team-graph.png"),
 ("图 A-3 技能审核（待审核技能、证据、领导评）", "screenshots/08-team-review.png"),
 ("图 A-4 任职资格标准（职级 P/T ↔ 能力等级）", "screenshots/17-jobs-grade.png"),
 ("图 A-5 JD 洞察：29 条 JD 列表与公司对标入口", "screenshots/15-jobs-jd.png"),
 ("图 A-6 团队技能地图（成员 × 技能热力图）", "screenshots/04-team-heatmap.png"),
 ("图 A-7 系统→模型配置", "screenshots/19-system-llm.png"),
 ("图 A-8 系统→账号管理（8 个账号、角色、绑定成员）", "screenshots/20-system-users.png"),
 ("图 A-9 系统→组织架构（184 节点）", "screenshots/21-system-org.png"),
 ("图 A-10 系统→审计日志（91 条）", "screenshots/22-system-audit.png"),
]
block = "## 附录 A 补充界面截图\n\n"
for t, f in items:
    block += "**%s**\n\n![%s](%s)\n\n" % (t, t, f)
s = s.replace("## 附录 A 补充界面截图\n\n", block, 1)
open(p, "w", encoding="utf-8").write(s)
print("appendix items:", len(items))
