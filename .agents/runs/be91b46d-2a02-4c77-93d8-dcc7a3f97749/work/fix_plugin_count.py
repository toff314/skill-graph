base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
p = base + r"\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
reps = [
 ("通过 10 个可插拔数据源（工时、知识库、GitLab、Jira、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）把员工的日常工作自动沉淀为技能证据",
  "通过 9 个可插拔数据源插件（工时、知识库、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加 Jira MCP 个人采集，把员工的日常工作自动沉淀为技能证据"),
 ("10 个可插拔数据源把工时、Wiki、GitLab、Jira、绩效、简历、招聘 JD 乃至 O*NET 基准接入统一数据模型",
  "9 个可插拔数据源插件（工时、Wiki、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加上 Jira MCP 个人采集，把员工日常工作接入统一数据模型"),
 ("最底层是数据源插件层（10 个插件）", "最底层是数据源插件层（9 个插件 + Jira MCP）"),
 ("| P1 数据没有打通 | 插件化数据源 + 统一数据模型 | 10 个插件；统一 skill/person/project/perf 数据模型；技能词典作为\"共同语言\" |",
  "| P1 数据没有打通 | 插件化数据源 + 统一数据模型 | 9 个插件 + Jira MCP；统一 skill/person/project/perf 数据模型；技能词典作为\"共同语言\" |"),
 ("2. **数据打通靠\"插件化\"而非\"替换\"**。10 个数据源插件把工时、Wiki、GitLab、Jira、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j 接入统一数据模型，员工几乎不用手填。",
  "2. **数据打通靠\"插件化\"而非\"替换\"**。9 个数据源插件（工时、Wiki、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加 Jira MCP 个人采集，把员工日常工作接入统一数据模型，员工几乎不用手填。"),
 ("| jira | collector | 指派给我的 issue（MCP） | issue 证据 → 过程分 | 本人 |",
  "| Jira（MCP） | collector | 指派给我的 issue（`creds.jiraMcpUrl`） | issue 证据 → 过程分 | 本人 |"),
 ("当前安装 9/9 个插件（表 6、图 2）。",
  "当前安装 9 个插件（表 6、图 2）；Jira 目前以个人 MCP 地址（`creds.jiraMcpUrl`）接入，暂未做成独立插件。"),
]
for a, b in reps:
    if a not in s: print("MISS:", a[:50])
    s = s.replace(a, b)
open(p, "w", encoding="utf-8").write(s)

p2 = base + r"\00-系统优缺点与问题诊断.md"
s = open(p2, encoding="utf-8").read()
s = s.replace("10 个数据源插件（工时 tengyun、Wiki、GitLab、Jira、绩效 jixiao、简历 resume、BOSS 直聘、O*NET 31.1、任职资格 grade、Neo4j）",
              "9 个数据源插件（工时 tengyun、Wiki、GitLab、绩效 jixiao、简历 resume、BOSS 直聘、O*NET 31.1、任职资格 grade、Neo4j）加 Jira MCP 个人采集")
open(p2, "w", encoding="utf-8").write(s)

p3 = base + r"\01-系统贡献与创新点.md"
s = open(p3, encoding="utf-8").read()
s = s.replace("## 1. 数据层贡献：10 个数据源插件，打通\"HR 数据 × 业务数据\"", "## 1. 数据层贡献：9 个数据源插件 + Jira MCP，打通\"HR 数据 × 业务数据\"")
s = s.replace("当前 qianxin 租户安装 9/9 个插件：", "当前 qianxin 租户安装 9 个插件（另有 Jira MCP 个人采集，不算独立插件）：")
open(p3, "w", encoding="utf-8").write(s)

p4 = base + r"\README-交付说明.md"
s = open(p4, encoding="utf-8").read()
s = s.replace("10 个数据源插件", "9 个数据源插件 + Jira MCP")
s = s.replace("技能标准 1+3+4、10 个数据源插件", "技能标准 1+3+4、9 个数据源插件 + Jira MCP")
open(p4, "w", encoding="utf-8").write(s)
print("patched all")
