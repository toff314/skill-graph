# -*- coding: utf-8 -*-
import io, sys
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\README-交付说明.md"
s = io.open(p, encoding="utf-8").read()
for old, new in [
    ("**验证**：`node --test tests/*.test.js` 112 条全部通过；", "**验证**：`node --test tests/*.test.js` 113 条全部通过；"),
    ("- 14 人（6 类岗位、6 个小组，ORG179–ORG184 为本次新增子组织）、75 项技能（新增 8 项前端/产品/测试技能）、61 项已认证；",
     "- 14 人（6 类岗位、6 个小组，ORG179–ORG184 为本次新增子组织）、89 项技能（含 14 项 O*NET 软技能；另新增 8 项前端/产品/测试技能）、75 项已认证；"),
    ("- 233 条人×技能：已认证 179 / 待确认 43 / 自评 11；技能覆盖率 99%；534 条证据；",
     "- 233 条人×技能：已认证 179 / 待确认 43 / 自评 11；技能覆盖率 83%（74/89）；534 条证据；"),
    ("LLM 分析 39 技能、4 类岗位）；228 条审计；", "LLM 分析 39 技能、4 类岗位）；284 条审计；"),
    ("- [x] 112 条单元测试通过（含天赋树、绩效反馈、O*NET 基准等）", "- [x] 113 条单元测试通过（含天赋树、绩效反馈、O*NET 基准等）"),
]:
    c = s.count(old)
    print(c, old[:50])
    if c != 1: sys.exit(1)
    s = s.replace(old, new)
io.open(p, "w", encoding="utf-8").write(s)
print("ok")
