# -*- coding: utf-8 -*-
"""Jira 补成独立插件（10 个插件）：文档统一口径。"""
import os
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"

def patch(fn, pairs):
    p = os.path.join(OUT, fn)
    s = open(p, encoding="utf-8").read()
    for a, b in pairs:
        if a not in s:
            raise SystemExit(f"[{fn}] not found: {a[:80]}")
        s = s.replace(a, b)
    open(p, "w", encoding="utf-8").write(s)
    print("patched", fn, len(pairs))

# ---------- 04 ----------
patch("04-论文-数字人力资源管理优化方案.md", [
    ("通过 9 个可插拔数据源插件（工时、知识库、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加 Jira MCP 个人采集，把员工的日常工作自动沉淀为技能证据；",
     "通过 10 个可插拔数据源插件（工时、知识库、GitLab、Jira、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j），把员工的日常工作自动沉淀为技能证据；"),
    ("9 个可插拔数据源插件（工时、Wiki、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加上 Jira MCP 个人采集，把员工日常工作接入统一数据模型；",
     "10 个可插拔数据源插件（工时、Wiki、GitLab、Jira、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j），把员工日常工作接入统一数据模型；"),
    ("最底层是数据源插件层（9 个插件 + Jira MCP）", "最底层是数据源插件层（10 个插件）"),
    ("当前安装 9 个插件（表 6、图 2）；Jira 目前以个人 MCP 地址（`creds.jiraMcpUrl`）接入，暂未做成独立插件。",
     "当前安装 10 个插件（表 6、图 2）；Jira 同样是独立插件，MCP 地址按个人凭据 `creds.jiraMcpUrl` 存（无租户级全局参数）。"),
    ("| Jira（MCP） | collector | 指派给我的 issue（`creds.jiraMcpUrl`） | issue 证据 → 过程分 | 本人 |",
     "| jira Jira | collector | 指派给我的 issue（个人 MCP 地址 `creds.jiraMcpUrl`） | issue 证据 → 过程分 | 本人 |"),
    ("注：表中 Jira 以个人 MCP 地址（`creds.jiraMcpUrl`）接入，不是独立插件；其余 9 项为已安装插件。\n\n", ""),
    ("![图 2 系统→插件：9 个数据源插件]", "![图 2 系统→插件：10 个数据源插件]"),
    ("| P1 数据没有打通 | 插件化数据源 + 统一数据模型 | 9 个插件 + Jira MCP；统一 skill/person/project/perf 数据模型；技能词典作为\"共同语言\" |",
     "| P1 数据没有打通 | 插件化数据源 + 统一数据模型 | 10 个插件；统一 skill/person/project/perf 数据模型；技能词典作为\"共同语言\" |"),
    ("2. **数据打通靠\"插件化\"而非\"替换\"**。9 个数据源插件（工时、Wiki、GitLab、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j）加 Jira MCP 个人采集，把员工日常工作接入统一数据模型，员工几乎不用手填。",
     "2. **数据打通靠\"插件化\"而非\"替换\"**。10 个数据源插件（工时、Wiki、GitLab、Jira、绩效、简历、BOSS 直聘、O*NET、任职资格、Neo4j），把员工日常工作接入统一数据模型，员工几乎不用手填。"),
])

# ---------- 01 ----------
patch("01-系统贡献与创新点.md", [
    ("## 1. 数据层贡献：9 个数据源插件 + Jira MCP，打通\"HR 数据 × 业务数据\"",
     "## 1. 数据层贡献：10 个数据源插件，打通\"HR 数据 × 业务数据\""),
    ("当前 qianxin 租户安装 9 个插件（另有 Jira MCP 个人采集，不算独立插件）：", "当前 qianxin 租户安装 10 个插件："),
    ("| `jira` | collector | 指派给我的 issue（Jira MCP） | issue 证据 → 过程分 |",
     "| `jira` Jira | collector | 指派给我的 issue（个人 Jira MCP 地址） | issue 证据 → 过程分 |"),
])

# ---------- 00 ----------
patch("00-系统优缺点与问题诊断.md", [
    ("9 个数据源插件（工时 tengyun、Wiki、GitLab、绩效 jixiao、简历 resume、BOSS 直聘、O*NET 31.1、任职资格 grade、Neo4j）加 Jira MCP 个人采集；",
     "10 个数据源插件（工时 tengyun、Wiki、GitLab、Jira、绩效 jixiao、简历 resume、BOSS 直聘、O*NET 31.1、任职资格 grade、Neo4j）；"),
])

# ---------- 03 ----------
patch("03-数据与截图索引.md", [
    ("KPI（14/89/193/99%）、9 个插件、绩效闭环四阶段", "KPI（14/89/193/99%）、10 个插件、绩效闭环四阶段"),
    ("| 18 | `18-system-plugins.png` | 系统 → 插件 | 9 个已安装插件、安装/配置状态 | 图 2 |",
     "| 18 | `18-system-plugins.png` | 系统 → 插件 | 10 个已安装插件（含 jira）、安装/配置状态 | 图 2 |"),
])

# ---------- README ----------
patch("README-交付说明.md", [
    ("9 个数据源插件 + Jira MCP", "10 个数据源插件"),
])
print("done")
