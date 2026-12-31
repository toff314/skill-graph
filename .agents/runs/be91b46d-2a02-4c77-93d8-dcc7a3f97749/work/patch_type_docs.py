# -*- coding: utf-8 -*-
"""文档补 type 字段（O*NET 三型）说明 + 审计/测试数字更新。"""
import json, os

OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
AUD = str(len(db["audits"]))  # 当前审计条数
print("audits =", AUD)

def patch(fn, pairs):
    p = os.path.join(OUT, fn)
    s = open(p, encoding="utf-8").read()
    for a, b in pairs:
        if a not in s:
            raise SystemExit(f"[{fn}] not found: {a[:70]}")
        s = s.replace(a, b)
    open(p, "w", encoding="utf-8").write(s)
    print("patched", fn, len(pairs))

# ---------- 04 论文 ----------
F4 = "04-论文-数字人力资源管理优化方案.md"
old1 = "1 个技能词典：每个技能有 `id / name / aliases / cat / def / levels[5] / refs / src / verified / standardizedBy` 等字段；3 类标准：8 大类别（云安全、后端、前端、测试、运维交付、产品/项目管理、通用能力、软技能）、字段标准（一句话定义 + 五级行为描述 + 别名 + 外部锚点）、等级标准（L1–L5 分数化）；4 类来源：JD、采集（工时/Wiki/Git/Jira）、简历（AI 评审）、项目（AI 拆解）。同时提供治理动线"
new1 = "1 个技能词典：每个技能有 `id / name / aliases / cat / type / def / levels[5] / refs / src / verified / standardizedBy` 等字段；3 类标准：8 大类别（云安全、后端、前端、测试、运维交付、产品/项目管理、通用能力、软技能）、字段标准（一句话定义 + 五级行为描述 + 别名 + 外部锚点）、等级标准（L1–L5 分数化）；4 类来源：JD、采集（工时/Wiki/Git/Jira）、简历（AI 评审）、项目（AI 拆解）。其中 `cat` 与 `type` 是两条正交的分类轴：`cat` 是业务领域（上列 8 大类），`type` 是沿用 O*NET 的能力类型——**技术**≈Software Skills（工具与技术栈，如 Kubernetes、Python）、**知识**≈Knowledge（领域知识，如密码学、合规、云安全架构）、**技能**≈Skills（可应用的能力与软技能，如需求分析、批判性思维）。当前 89 项中 技术 40 / 知识 20 / 技能 29（14 项软技能均属\"技能\"），`type` 与该技能 O*NET 锚点的 `kind` 一一对应（tech→技术、skill→技能、knowledge→知识）；词典页设\"类型\"列与筛选，新增 / 编辑弹窗可选类型（接口校验三值之一）。同时提供治理动线"

F4_pairs = [
    (old1, new1),
    ("![图 3 技能词典：89 项技能、8 类、五级描述与认证状态]",
     "![图 3 技能词典：89 项技能、8 类、类型（技术/知识/技能）列与筛选、五级描述与认证状态]"),
    ("当前共 149 条锚点（37 项技能、154 条 O*NET refs），候选清零。",
     "当前共 149 条锚点（37 项技能、154 条 O*NET refs），候选清零。词典的 `type` 字段（§5.3）与锚点 `kind` 严格对齐：149 条锚点覆盖的 37 项技能，其 `type` 与 `kind` 的映射（tech→技术、skill→技能、knowledge→知识）全部一致。"),
    ("| 技能词典 | 89 项，8 类；75 项已认证；154 条 O\\*NET 锚点（37 项技能） |",
     "| 技能词典 | 89 项，8 类；类型 技术 40 / 知识 20 / 技能 29；75 项已认证；154 条 O\\*NET 锚点（37 项技能） |"),
    ("| 审计 | 284 条 |", f"| 审计 | {AUD} 条 |"),
    ("![图 A-9 系统→审计日志（284 条）]", f"![图 A-9 系统→审计日志（{AUD} 条）]"),
]
patch(F4, F4_pairs)

# ---------- 03 数据与截图索引 ----------
F3 = "03-数据与截图索引.md"
F3_pairs = [
    ("| 技能（词典） | 89 | 8 类：云安全 31 / 后端 19 / 软技能 14 / 运维交付 7 / 通用能力 5 / 前端 5 / 产品·项目管理 4 / 测试 4 |",
     "| 技能（词典） | 89 | 8 类：云安全 31 / 后端 19 / 软技能 14 / 运维交付 7 / 通用能力 5 / 前端 5 / 产品·项目管理 4 / 测试 4；类型（O*NET 三型）：技术 40 / 知识 20 / 技能 29 |"),
    ("| 技能标准 | 75 verified / 14 待认证（新增技能 8 + 未认证 6） | 每项有 def + 5 级行为描述 + 别名 + O*NET 锚点（37 项技能 154 条 refs） |",
     "| 技能标准 | 75 verified / 14 待认证（新增技能 8 + 未认证 6） | 每项有 type（技术/知识/技能）+ def + 5 级行为描述 + 别名 + O*NET 锚点（37 项技能 154 条 refs） |"),
    ("| 16 | `16-jobs-dictionary.png` | 职位与技能 → 技能词典 | 89 技能（含 14 项 O*NET 软技能；def、5 级描述、别名、refs、verified） | 图 3 |",
     "| 16 | `16-jobs-dictionary.png` | 职位与技能 → 技能词典 | 89 技能（含 14 项 O*NET 软技能；列为 编号 / 技能名称 / 类别 / 类型 / 定义 / 来源 / 人数，可按类别 + 类型筛选；def、5 级描述、别名、refs、verified） | 图 3 |"),
    ("| 审计日志 | 284 条 |", f"| 审计日志 | {AUD} 条 |"),
    ("审计记录（284 条）；含 onet.anchor.confirm / onet.baseline.apply / neo4j.sync 等",
     f"审计记录（{AUD} 条）；含 onet.anchor.confirm / onet.baseline.apply / skill.type.set / neo4j.sync 等"),
    ("# 5) 测试：node --test tests/*.test.js（113 条通过）", "# 5) 测试：node --test tests/*.test.js（114 条通过）"),
]
patch(F3, F3_pairs)

# ---------- 01 系统贡献与创新点 ----------
F1 = "01-系统贡献与创新点.md"
F1_pairs = [
    ("- **1 个技能词典**：`skills[]`，字段 `id / name / aliases / cat / def / levels[5] / refs / src / verified / standardizedBy`。",
     "- **1 个技能词典**：`skills[]`，字段 `id / name / aliases / cat / type / def / levels[5] / refs / src / verified / standardizedBy`；`type` 是 O*NET 三型的类型轴（技术 40 / 知识 20 / 技能 29），与业务类别 `cat` 正交。"),
    ("- 审计：284 条", f"- 审计：{AUD} 条"),
    ("单元测试 113 条（含天赋树、绩效反馈、O*NET 基准等）", "单元测试 114 条（含天赋树、绩效反馈、O*NET 基准、技能 type 等）"),
    ("29 条 JD / 284 条审计 / 2 个战略规划 / 24 条 XP 事件。", f"29 条 JD / {AUD} 条审计 / 2 个战略规划 / 24 条 XP 事件。"),
]
patch(F1, F1_pairs)

# ---------- 00 系统优缺点与问题诊断 ----------
F0 = "00-系统优缺点与问题诊断.md"
patch(F0, [("审计日志 284 条", f"审计日志 {AUD} 条")])

# ---------- README ----------
FR = "README-交付说明.md"
FR_pairs = [
    ("`node --test tests/*.test.js` 113 条全部通过", "`node --test tests/*.test.js` 114 条全部通过"),
    ("89 项技能（含 14 项 O*NET 软技能；另新增 8 项前端/产品/测试技能）、75 项已认证；",
     "89 项技能（含 14 项 O*NET 软技能；另新增 8 项前端/产品/测试技能；类型 技术 40 / 知识 20 / 技能 29）、75 项已认证；"),
    ("LLM 分析 39 技能、4 类岗位）；284 条审计；", f"LLM 分析 39 技能、4 类岗位）；{AUD} 条审计；"),
    ("- [x] 113 条单元测试通过（含天赋树、绩效反馈、O*NET 基准等）", "- [x] 114 条单元测试通过（含天赋树、绩效反馈、O*NET 基准、技能 type 等）"),
]
patch(FR, FR_pairs)
print("done")
