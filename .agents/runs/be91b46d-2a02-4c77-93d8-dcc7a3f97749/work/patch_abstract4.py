# -*- coding: utf-8 -*-
import io, sys
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = io.open(p, encoding="utf-8").read()
for old, new in [
    ("用统一的技能标准（7 大类、L1–L5 五级行为描述与 0–100 分数化、同义词去重、O*NET 锚点、AI 补全加 COE 认证）",
     "用统一的技能标准（8 大类、L1–L5 五级行为描述与 0–100 分数化、同义词去重、O*NET 锚点、AI 补全加 COE 认证）"),
    ("方案在 14 名成员、75 项技能、6 个项目的真实场景数据上运行，已实现 99% 的技能覆盖率、179 条已认证技能、2 场 Boss 击杀与 2 个战略规划等初步成效。",
     "方案在 14 名成员、89 项技能、6 个项目的真实场景数据上运行，已实现 83% 的技能覆盖率、179 条已认证技能、2 场 Boss 击杀与 2 个战略规划等初步成效。"),
]:
    c = s.count(old)
    print(c, old[:50])
    if c != 1: sys.exit(1)
    s = s.replace(old, new)
io.open(p, "w", encoding="utf-8").write(s)
print("ok")
