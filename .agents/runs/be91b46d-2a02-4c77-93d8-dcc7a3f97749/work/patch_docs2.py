# -*- coding: utf-8 -*-
"""同步 00 / 01 / 03 / README 的数字与 O*NET 新功能说明。逐条替换并断言命中次数。"""
import io, sys

BASE = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
files = {}
for n in ["00-系统优缺点与问题诊断.md", "01-系统贡献与创新点.md", "03-数据与截图索引.md", "README-交付说明.md"]:
    files[n] = io.open(BASE + "\\" + n, encoding="utf-8").read()


def rep(fn, old, new, n=1):
    s = files[fn]
    c = s.count(old)
    if c != n:
        print("!!", fn, "count", c, "expected", n, "for:", old[:70].replace("\n", "\\n"))
        sys.exit(1)
    files[fn] = s.replace(old, new)
    print("ok", fn[:6], old[:50].replace("\n", "\\n"))


f00 = "00-系统优缺点与问题诊断.md"
f01 = "01-系统贡献与创新点.md"
f03 = "03-数据与截图索引.md"
frd = "README-交付说明.md"

# ---------- 00 ----------
rep(f00, "审计日志 110 条 |", "审计日志 160 条 |")

# ---------- 01 ----------
rep(f01,
    "- **三个用处**：\n  1. 技能 `refs` 锚点：每条技能挂 O*NET 职业/技能引用（如 SK41 云安全 → `15-1212 Information Security Analysts`）；\n  2. **RIASEC 职业兴趣测评**：`server/interest.js` 30 题（R/I/A/S/E/C 各 5 题，1–5 分），得分雷达 + 前三代码 + 岗位方向匹配（`roleHints`）；结果只存一份 `interestResult`（当前：SAE）；\n  3. 岗位 → O*NET 职业匹配（SOC 码 + 要素匹配）。",
    "- **四个用处**（`/api/onet/*` 5 个接口）：\n  1. 技能 `refs` 锚点：规则算出 109 条候选（技术工具同名 + 中文要素词表），COE 确认后写 `onetAlign` + `skill.refs`；当前已确认 45 条（18 项技能共 50 条 O*NET refs），剩 64 条候选；\n  2. **岗位基线对照 + 一键合入**：6 个岗位 → 6 个 SOC（`ROLE_SOC`）；`roleBaseline` 把 O*NET 要素（技能/知识 Importance≥3.5；技术工具按 Hot / In Demand 经验规则）换算 L1–L5 后与 `roleReqs` 比对，产出 add / raise / keep 差异；「一键合入」只升不降（`max(我方, 基线)`），记审计 `onet.baseline.apply`。当前差异 6 条，已合入 4 条（后端需求分析 新增 L3；测试 Linux、前端 Git、后端 Git 提升到 L2），运维/交付 2 条待评审；\n  3. **RIASEC 职业兴趣测评**：`server/interest.js` 30 题（R/I/A/S/E/C 各 5 题，1–5 分），得分雷达 + 前三代码 + 岗位方向匹配（`roleHints` 由 O*NET `career_interest_types` 推导，未装 onet 回退原值）；结果只存一份 `interestResult`（当前：SAE）；\n  4. 岗位 → O*NET 职业匹配（SOC 码 + 要素匹配）。")
rep(f01, "- **落地数据**：7 个有人的团队节点；14 条缺口；17 个单点风险；2 个战略规划（5 项 / 2 项，进度 100% / 50%）。",
    "- **落地数据**：7 个有人的团队节点；15 条缺口；17 个单点风险；2 个战略规划（5 项 / 2 项，进度 100% / 50%）。")
rep(f01, "- 审计：110 条（登录、技能认证、评分、天赋树、反馈、JD 分析、Boss 击杀、战略规划 …）。",
    "- 审计：160 条（登录、技能认证、评分、天赋树、反馈、JD 分析、Boss 击杀、战略规划、O*NET 锚点确认 45 / 基线合入 3 …）。")
rep(f01, "单元测试 49 条（含天赋树、绩效反馈）。", "单元测试 112 条（含天赋树、绩效反馈、O*NET 基准等）。")
rep(f01, "29 条 JD / 110 条审计 / 2 个战略规划", "29 条 JD / 160 条审计 / 2 个战略规划")

# ---------- 03 ----------
rep(f03, "> 素材日期：2026-12-30。", "> 素材日期：2026-12-31。")
rep(f03, "| 技能标准 | 61 verified / 14 待认证（新增技能 8 + 未认证 6） | 每项有 def + 5 级行为描述 + 别名 + 部分 O*NET 锚点 |",
    "| 技能标准 | 61 verified / 14 待认证（新增技能 8 + 未认证 6） | 每项有 def + 5 级行为描述 + 别名 + O*NET 锚点（18 项技能 50 条 refs） |")
rep(f03, "| 岗位技能矩阵 | 6 个岗位 roleReqs | 后端 10 项、安全研究 12 项、测试 8 项、运维交付 11 项、前端 7 项、产品·项目管理 6 项 |",
    "| 岗位技能矩阵 | 6 个岗位 roleReqs（合计 55 项） | 后端 11 项、安全研究 12 项、测试 8 项、运维交付 11 项、前端 7 项、产品·项目管理 6 项；其中 3 个岗位经 O*NET 岗位基线合入更新（后端 +需求分析 L3、Git L1→L2；测试 Linux L1→L2；前端 Git L1→L2） |\n| O*NET 基准 | 1,016 职业 / 31,850 技能要素 / 30,030 知识要素 / 31,821 技术工具 / 18,838 任务 | 6 个岗位→SOC；已确认锚点 45 条（候选 64 条）；岗位基线差异 6 条：已合入 4 条（提升 3、新增 1），运维/交付 2 条（网络诊断 L3、需求分析 L3）待评审 |")
rep(f03, "| 审计日志 | 110 条 | 登录 / 技能认证 / 评分 / 天赋树 / 反馈 / JD 分析 / Boss 击杀 / 战略规划 … |",
    "| 审计日志 | 160 条 | 登录 / 技能认证 / 评分 / 天赋树 / 反馈 / JD 分析 / Boss 击杀 / 战略规划 / O*NET 锚点确认 45 / 基线合入 3 / neo4j.sync … |")
rep(f03, "> 说明：全部 22 张截图均已做脱敏处理", "> 说明：全部 24 张截图均已做脱敏处理")
rep(f03, "团队战力排行（7 行）、技能缺口 14 条、单点风险 17 条、关系图节点 101 / 关系 303（内嵌 SVG，含「已自动同步到 Neo4j：101 节点 / 303 关系（11:34；截图拍摄时为 09:42）」状态与「查看技能图谱 →」入口）",
    "团队战力排行（7 行）、技能缺口 15 条、单点风险 17 条、关系图节点 101 / 关系 303（内嵌 SVG，含「已自动同步到 Neo4j：101 节点 / 303 关系（11:45）」状态与「查看技能图谱 →」入口）")
rep(f03, "| 22 | `22-system-audit.png` | 系统 → 审计日志 | 审计记录（110 条） | 图 A-9 |",
    "| 22 | `22-system-audit.png` | 系统 → 审计日志 | 审计记录（160 条）；含 onet.anchor.confirm / onet.baseline.apply / neo4j.sync 等 | 图 A-9 |\n| 23 | `23-jobs-onet-baseline.png` | 职位与技能 → O*NET 基准 → 岗位基线（运维/交付） | O*NET 31.1 统计（1,016 职业 / 31,850 技能 / 30,030 知识 / 31,821 技术工具 / 18,838 任务）；6 个岗位标签（含差异数，运维/交付 · 差异 2）；运维/交付基线表（新增 2：网络诊断 L3、需求分析 L3；已满足：Linux；其余未对齐）；「合入所选（2）」 | 图 A-10 |\n| 24 | `24-jobs-onet-anchors.png` | 职位与技能 → O*NET 基准 → 技能锚点候选 | 规则候选 64 条（技能 / SOC·要素 / 类型 / Hot·In Demand / 来源 / 确认）；已确认锚点 45 条（技能 / SOC / 要素 / 类型 / 确认人 admin / 时间） | 图 A-11 |")
rep(f03, "# 3) 截图：工作目录 shots.py（Playwright 无头 Chrome）", "# 3) 截图：工作目录 shots_mask3.py（Playwright 无头 Chrome）")
rep(f03, "# 5) 测试：node --test tests/*.test.js（49 条通过）", "# 5) 测试：node --test tests/*.test.js（112 条通过）")

# ---------- README ----------
rep(frd, "数据集概览、22 张截图索引、3 张图表索引、复现方式", "数据集概览、24 张截图索引、3 张图表索引、复现方式")
rep(frd, "**论文成稿（Word，55 页）**", "**论文成稿（Word，57 页）**", 1) if False else None
rep(frd, "| 8 | `screenshots/` | 22 张系统界面整页截图（1600×1000 @1.5x） |", "| 8 | `screenshots/` | 24 张系统界面整页截图（1600×1000 @1.5x） |")
rep(frd, "- **图**：正文 16 张（架构图 + 数据图 + 系统截图），附录 A 9 张（A-1 ~ A-9）", "- **图**：正文 16 张（架构图 + 数据图 + 系统截图），附录 A 11 张（A-1 ~ A-11）")
rep(frd, "**验证**：`node --test tests/*.test.js` 100 条全部通过；`npm run build` 通过；Playwright 22 页截图 0 console error。",
    "**验证**：`node --test tests/*.test.js` 112 条全部通过；`npm run build` 通过；Playwright 24 页截图 0 console error。")
rep(frd, "110 条审计；", "160 条审计；")
rep(frd, "- [x] 49→100 条单元测试通过（含新增天赋树、绩效反馈测试）", "- [x] 112 条单元测试通过（含天赋树、绩效反馈、O*NET 基准等）")
rep(frd, "- [x] 前端 `npm run build` 通过；22 页截图 0 console error", "- [x] 前端 `npm run build` 通过；24 页截图 0 console error")
rep(frd, "- [x] 全部 22 张截图已脱敏", "- [x] 全部 24 张截图已脱敏")

for n, s in files.items():
    io.open(BASE + "\\" + n, "w", encoding="utf-8").write(s)
    print("written", n, len(s))
