# -*- coding: utf-8 -*-
"""给 qianxin 租户 db.json 补齐演示数据（2026-12-30）。
- 技能标准（def / 5 级 / 别名 / 验证）、补前端/PM/测试技能
- 岗位技能矩阵 roleReqs
- 组织子团队 ORG179-ORG184 + 10 名新成员 + 技能/证据/得分
- 项目（进行中 / 规划中 / 预研）
- 绩效闭环完整数据（含 review / feedback）
- 战略规划、JD 技能标签、账号（manager/hrbp/coe）
"""
import json, hashlib, math, random, copy

random.seed(20261230)
PATH = r"D:\work\skill-graph\server\data\db.json"
d = json.load(open(PATH, encoding="utf-8"))

BASE = [0, 10, 30, 50, 70, 90]


def r1(x):
    return math.floor(x * 10 + 0.5) / 10


def level_of(score):
    if score >= 80:
        return 5
    if score >= 60:
        return 4
    if score >= 40:
        return 3
    if score >= 20:
        return 2
    if score > 0:
        return 1
    return 0


def recalc_person(p):
    for sid, e in (p.get("skills") or {}).items():
        ev = e.get("ev") or []
        n = lambda t: sum(1 for x in ev if x.get("t") == t)
        rl = min(5, max(0, int(e.get("resumeLevel") or 0)))
        cl = min(5, max(0, int(e.get("collectLevel") or 0)))
        base = max(BASE[rl], BASE[cl])
        bonus = min(
            20,
            min(10, 2 * n("工时系统"))
            + min(5, 1.25 * n("Wiki"))
            + min(5, 1.25 * n("GitLab"))
            + min(5, 1.25 * n("Jira"))
            + min(10, sum(float(x.get("pts") or 3) for x in ev if x.get("t") == "项目")),
        )
        process = min(80, r1(base + bonus))
        self_ = min(10, float(e.get("self") or 0))
        leader = min(10, float(e.get("leader") or 0))
        score = min(100, r1(process + self_ + leader))
        e["process"] = process
        e["score"] = score
        e["level"] = level_of(score)


# ---------------- 1. meta ----------------
d["meta"]["org"] = "产研中心 / 产研BG / 云与大数据安全BU / 云安全管理事业部"
d["meta"]["unitShort"] = "云安全管理事业部"
d["meta"]["period"] = "2026 年度 Q4 绩效考核"
d["meta"]["note"] = "云安全管理事业部 · 技能图谱与绩效闭环（2026Q4 演示数据）"
d["meta"]["updated"] = "2026-12-30"

# ---------------- 2. 技能标准 ----------------
DEFS = {
    "PHP": "PHP 语言与生态的后端开发（语法、框架、性能与安全）",
    "Golang": "Go 语言并发编程、工程化与后端服务开发",
    "Rust": "Rust 内存安全编程与系统级开发",
    "MySQL": "MySQL 数据库设计、SQL 优化与高可用",
    "PostgreSQL": "PostgreSQL 数据建模、索引与查询优化",
    "Redis": "Redis 缓存设计、集群与数据持久化",
    "Elasticsearch": "Elasticsearch 检索建模与集群运维",
    "ClickHouse": "ClickHouse 列式存储建模与海量数据分析",
    "CIEM": "云身份权限管理（CIEM）：过度授权识别与权限风险治理",
    "容器": "容器技术原理、镜像构建与运行时安全",
    "Terraform": "Terraform 基础设施即代码（IaC）与多云编排",
    "gRPC": "gRPC 服务定义、双向流与高性能 RPC 通信",
    "防火墙": "云防火墙/网络防火墙策略配置与检查项验证",
    "WAF": "Web 应用防火墙（WAF）规则、策略与绕过验证",
    "安全运营": "安全运营体系：告警研判、事件响应与运营流程",
    "IAM": "身份与访问管理（IAM）：用户、角色、策略与最小权限",
    "漏洞挖掘": "漏洞原理分析、挖掘方法与修复验证",
    "等保": "网络安全等级保护（等保）合规要求与测评整改",
    "合规": "云安全合规基线、法规要求与审计支撑",
    "身份认证": "身份认证协议与技术（SSO / OAuth / OIDC）",
    "SOC": "安全运营中心（SOC）平台与告警协同",
    "监控": "系统与业务监控体系（指标、日志、链路）",
    "告警": "告警规则、分级与通知渠道配置",
    "Linux": "Linux 系统管理、性能分析与排障",
    "零信任": "零信任架构理念与落地（身份、设备、持续验证）",
    "SIEM": "安全信息与事件管理（SIEM）日志关联分析",
    "SRE": "站点可靠性工程：SLO、容量与稳定性建设",
    "实施": "客户现场部署、交付实施与问题处理",
    "需求分析": "需求调研、分析与需求文档编写",
    "自动化测试": "自动化测试框架、脚本与持续集成",
    "AI": "人工智能基础与 AI 技术在安全场景的应用",
    "性能测试": "性能测试方案、压测工具与瓶颈分析",
    "云安全": "云安全总体知识（CSPM / CWPP / CIEM）与治理实践",
    "云原生安全架构": "云原生环境的安全架构设计与最佳实践",
    "Kubernetes": "Kubernetes 集群、编排与安全配置",
    "云原生安全框架": "云原生安全框架（PSP / PSS / OPA）与策略落地",
    "Trivy": "Trivy 镜像与依赖漏洞扫描",
    "Custdion": "Cloud Custodian 云资源策略与合规自动修复",
    "Falco": "Falco 运行时安全检测与规则编写",
    "Nuevector": "NeuVector 容器安全平台与运行时防护",
    "PrismaCloud": "Prisma Cloud 云安全态势管理平台",
    "kube-bench": "kube-bench 对 Kubernetes CIS 基线检查",
    "Python": "Python 脚本开发、数据处理与自动化",
    "Vue": "Vue 前端框架与组件化开发",
    "设计模式": "常用设计模式与软件设计原则",
    "微服务": "微服务架构、服务治理与分布式设计",
    "大型重构": "遗留系统的架构重构与技术债治理",
    "Nginx": "Nginx 反向代理、负载均衡与配置调优",
    "网络诊断": "网络问题定位与排查方法",
    "postman": "Postman 接口调试与自动化测试",
    "tcpdump": "tcpdump 抓包与流量分析",
    "wireshark": "Wireshark 抓包分析与协议解析",
    "TCP/IP": "TCP/IP 协议栈原理与网络通信",
    "CI/CD": "持续集成 / 持续交付流水线设计与落地",
    "Jenkins": "Jenkins 流水线配置与插件管理",
    "Ansible": "Ansible 自动化部署与配置管理",
    "Helm": "Helm Chart 打包与 Kubernetes 应用发布",
    "Composer": "PHP Composer 依赖管理与包发布",
    "Makefile": "Makefile 构建规则与自动化构建",
    "rpm": "RPM 包制作与软件包分发",
    "Git": "Git 版本控制、分支规范与协作流程",
    "技术方案": "技术方案设计、评审与文档撰写",
    "Agent": "智能体（Agent）设计与工具调用开发",
    "可观测": "可观测性体系：日志、指标、链路追踪",
    "交付": "项目交付流程、验收与客户沟通",
    "大模型": "大语言模型原理、提示工程与应用落地",
    "单元测试": "单元测试设计、覆盖率与测试框架",
}

LEVEL_TPL = {
    "云安全": [
        "了解{n}的概念与常见风险场景，能在指导下完成配置与验证",
        "能独立完成{n}相关的检查项、规则配置与问题验证",
        "能负责{n}模块的方案设计，解决复杂问题并输出规范",
        "能主导{n}体系架构与技术攻关，带教他人",
        "在{n}领域形成公司 / 行业级影响力，参与标准制定",
    ],
    "后端": [
        "了解{n}的基本原理，能在指导下完成编码与调试",
        "能独立完成{n}相关的功能开发与问题排查",
        "能负责{n}模块的设计与性能优化，解决复杂问题",
        "能主导{n}相关的架构选型与技术攻关，带教他人",
        "在{n}领域形成公司 / 行业级影响力",
    ],
    "前端": [
        "了解{n}的基本用法，能在指导下完成页面开发",
        "能独立完成{n}相关的组件开发与问题排查",
        "能负责{n}模块的设计与性能优化，解决复杂问题",
        "能主导{n}相关的技术选型与架构设计，带教他人",
        "在{n}领域形成公司 / 行业级影响力",
    ],
    "测试": [
        "了解{n}的基本方法，能在指导下编写用例",
        "能独立完成{n}的用例执行与缺陷跟踪",
        "能负责{n}方案设计，覆盖核心场景与边界",
        "能主导{n}体系建设与质量改进，带教他人",
        "在{n}领域形成公司 / 行业级影响力",
    ],
    "运维交付": [
        "了解{n}的基本操作，能在指导下完成日常运维",
        "能独立完成{n}的部署、配置与故障处理",
        "能负责{n}方案设计与稳定性优化，解决复杂问题",
        "能主导{n}体系建设与技术攻关，带教他人",
        "在{n}领域形成公司 / 行业级影响力",
    ],
    "产品/项目管理": [
        "了解{n}的基本方法，能在指导下参与需求或项目工作",
        "能独立完成{n}的需求梳理与执行跟进",
        "能负责{n}的方案设计与跨团队协调",
        "能主导{n}体系与关键项目，带教他人",
        "在{n}领域形成公司 / 行业级影响力",
    ],
    "通用能力": [
        "了解{n}的基本知识，能在指导下应用",
        "能独立运用{n}完成日常工作",
        "能熟练运用{n}解决复杂问题并分享经验",
        "能主导{n}在团队内的推广与最佳实践",
        "在{n}领域形成公司 / 行业级影响力",
    ],
}

ALIASES = {
    "Kubernetes": ["K8s", "K8S"],
    "容器": ["Docker"],
    "Golang": ["Go"],
    "PostgreSQL": ["Postgres"],
    "单元测试": ["UT"],
    "CI/CD": ["CICD"],
    "技术方案": ["方案设计"],
    "大模型": ["LLM"],
}

UNVERIFIED = {"Composer", "Makefile", "rpm", "Custdion", "Nuevector", "PrismaCloud"}

# 新增技能：前端 4 个、产品/项目管理 3 个、测试 1 个
NEW_SKILLS = [
    ("SK77", "TypeScript", "前端", "TypeScript 类型系统与前端工程实践"),
    ("SK78", "JavaScript", "前端", "JavaScript 语言基础与浏览器运行机制"),
    ("SK79", "React", "前端", "React 组件化开发与状态管理"),
    ("SK80", "HTML/CSS", "前端", "HTML/CSS 布局、响应式与样式工程"),
    ("SK81", "项目管理", "产品/项目管理", "项目计划、进度、风险与干系人管理"),
    ("SK82", "产品设计", "产品/项目管理", "产品方案设计、原型与用户体验"),
    ("SK83", "敏捷开发", "产品/项目管理", "敏捷开发流程与迭代协作（Scrum / Kanban）"),
    ("SK84", "测试用例设计", "测试", "等价类、边界值等测试用例设计方法"),
]

for s in d["skills"]:
    name = s["name"]
    if name == "Vue":
        s["cat"] = "前端"
    cat = s.get("cat") or "通用能力"
    s["def"] = DEFS.get(name, f"{name} 相关能力")
    s["levels"] = [t.format(n=name) for t in LEVEL_TPL.get(cat, LEVEL_TPL["通用能力"])]
    if name in ALIASES:
        s["aliases"] = ALIASES[name]
    if name not in UNVERIFIED:
        s["verified"] = True
        s["verifiedAt"] = "2026-12-26"
    s["standardizedBy"] = "llm"
    s["standardizedAt"] = "2026-12-24"

existing_ids = {s["id"] for s in d["skills"]}
for sid, name, cat, definition in NEW_SKILLS:
    if sid in existing_ids:
        continue
    d["skills"].append(
        {
            "id": sid,
            "name": name,
            "cat": cat,
            "def": definition,
            "levels": [t.format(n=name) for t in LEVEL_TPL[cat]],
            "aliases": [],
            "src": ["人工"],
            "verified": False,
            "standardizedBy": "人工",
            "standardizedAt": "2026-12-28",
        }
    )

# O*NET 锚点（示例，若干条）
ONET_REFS = {
    "SK41": ("15-1212 Information Security Analysts — Knowledge: Computers and Electronics", "https://www.onetonline.org/link/summary/15-1212.00"),
    "SK44": ("15-1244 Network and Computer Systems Administrators — Skills: Systems Analysis", "https://www.onetonline.org/link/summary/15-1244.00"),
    "SK03": ("15-1252 Software Developers — Skills: Programming", "https://www.onetonline.org/link/summary/15-1252.00"),
    "SK05": ("15-1242 Database Administrators — Knowledge: Databases", "https://www.onetonline.org/link/summary/15-1242.00"),
    "SK37": ("15-1211 Computer Systems Analysts — Skills: Systems Evaluation", "https://www.onetonline.org/link/summary/15-1211.00"),
}
for s in d["skills"]:
    if s["id"] in ONET_REFS and not s.get("refs"):
        txt, url = ONET_REFS[s["id"]]
        s["refs"] = [{"t": "O*NET", "text": txt, "url": url}]

# ---------------- 3. roleReqs（岗位技能矩阵） ----------------
d["roleReqs"] = {
    "backend": [["SK03", 3], ["SK05", 2], ["SK08", 2], ["SK09", 2], ["SK20", 2], ["SK04", 2], ["SK55", 2], ["SK41", 2], ["SK71", 2], ["SK70", 1]],
    "sec": [["SK41", 3], ["SK42", 2], ["SK24", 2], ["SK21", 2], ["SK22", 2], ["SK23", 2], ["SK25", 2], ["SK27", 2], ["SK18", 2], ["SK44", 2], ["SK32", 2], ["SK76", 1]],
    "qa": [["SK38", 3], ["SK40", 2], ["SK76", 2], ["SK18", 2], ["SK44", 2], ["SK24", 2], ["SK32", 1], ["SK59", 1]],
    "ops": [["SK32", 3], ["SK30", 2], ["SK31", 2], ["SK35", 2], ["SK36", 2], ["SK63", 2], ["SK64", 2], ["SK65", 2], ["SK44", 2], ["SK73", 2], ["SK74", 2]],
    "frontend": [["SK53", 3], ["SK77", 3], ["SK78", 2], ["SK79", 2], ["SK80", 2], ["SK57", 1], ["SK70", 1]],
    "pm": [["SK37", 3], ["SK81", 3], ["SK82", 2], ["SK83", 2], ["SK42", 1], ["SK71", 2]],
}

# ---------------- 4. 组织子团队 + 人员 ----------------
SUBORGS = [
    {"id": "ORG179", "name": "平台研发组", "parentId": "ORG174", "leaderId": "p5", "order": 1},
    {"id": "ORG180", "name": "检测引擎组", "parentId": "ORG174", "leaderId": "p9", "order": 2},
    {"id": "ORG181", "name": "前端体验组", "parentId": "ORG174", "leaderId": "p7", "order": 3},
    {"id": "ORG182", "name": "测试验证组", "parentId": "ORG174", "leaderId": "p11", "order": 4},
    {"id": "ORG183", "name": "交付实施组", "parentId": "ORG174", "leaderId": "p4", "order": 5},
    {"id": "ORG184", "name": "产品规划组", "parentId": "ORG174", "leaderId": "p13", "order": 6},
]
org_ids = {o["id"] for o in d["orgs"]}
for o in SUBORGS:
    if o["id"] not in org_ids:
        d["orgs"].append(o)
for o in d["orgs"]:
    if o["id"] == "ORG174":
        o["leaderId"] = "p5"

ORG_OF = {"p1": "ORG179", "p2": "ORG180", "p3": "ORG182", "p4": "ORG183"}
TEAM_OF = {"p1": "平台研发组", "p2": "检测引擎组", "p3": "测试验证组", "p4": "交付实施组"}
for p in d["people"]:
    if p["id"] in ORG_OF:
        p["orgId"] = ORG_OF[p["id"]]
        p["unit"] = "云安全管理事业部·" + TEAM_OF[p["id"]]

# 新成员：id, name, role, title, gradeP, gradeT, orgId, team, load, email
NEW_PEOPLE = [
    ("p5", "王浩然", "backend", "后端开发", "P3", "T6", "ORG179", "平台研发组", 76, "wanghaoran@example.com"),
    ("p6", "李婧", "backend", "后端开发", "P2", "T5", "ORG179", "平台研发组", 62, "lijing@example.com"),
    ("p7", "陈思远", "frontend", "前端开发", "P3", "T6", "ORG181", "前端体验组", 72, "chensiyuan@example.com"),
    ("p8", "赵雪", "frontend", "前端开发", "P2", "T5", "ORG181", "前端体验组", 58, "zhaoxue@example.com"),
    ("p9", "周明", "sec", "安全研究", "P3", "T6", "ORG180", "检测引擎组", 84, "zhouming@example.com"),
    ("p10", "孙悦", "sec", "安全研究", "P2", "T5", "ORG180", "检测引擎组", 66, "sunyue@example.com"),
    ("p11", "吴昊", "qa", "测试", "P2", "T5", "ORG182", "测试验证组", 61, "wuhao@example.com"),
    ("p12", "郑欣", "ops", "运维/交付", "P2", "T5", "ORG183", "交付实施组", 52, "zhengxin@example.com"),
    ("p13", "冯磊", "pm", "产品/项目管理", "P3", "T6", "ORG184", "产品规划组", 70, "fenglei@example.com"),
    ("p14", "韩雨", "pm", "产品/项目管理", "P2", "T5", "ORG184", "产品规划组", 56, "hanyu@example.com"),
]

# 每个新成员的技能（sid, 等级）
SKILL_PLAN = {
    "p5": [("SK03", 4), ("SK05", 3), ("SK08", 3), ("SK09", 3), ("SK20", 3), ("SK04", 3), ("SK55", 3), ("SK41", 2), ("SK71", 3), ("SK70", 2), ("SK54", 2), ("SK44", 2)],
    "p6": [("SK03", 3), ("SK05", 2), ("SK09", 2), ("SK20", 2), ("SK52", 2), ("SK70", 2), ("SK57", 2), ("SK62", 2)],
    "p7": [("SK53", 4), ("SK77", 3), ("SK78", 3), ("SK79", 3), ("SK80", 3), ("SK57", 1), ("SK70", 2)],
    "p8": [("SK53", 3), ("SK77", 2), ("SK78", 2), ("SK80", 2), ("SK79", 2), ("SK70", 1)],
    "p9": [("SK41", 4), ("SK42", 3), ("SK24", 3), ("SK21", 2), ("SK22", 2), ("SK23", 3), ("SK25", 2), ("SK27", 2), ("SK18", 3), ("SK44", 3), ("SK32", 3), ("SK76", 2), ("SK29", 3), ("SK34", 2)],
    "p10": [("SK41", 3), ("SK42", 2), ("SK24", 2), ("SK21", 2), ("SK22", 3), ("SK23", 2), ("SK25", 2), ("SK27", 2), ("SK18", 2), ("SK44", 2), ("SK32", 2)],
    "p11": [("SK38", 4), ("SK40", 3), ("SK76", 3), ("SK18", 2), ("SK44", 2), ("SK24", 2), ("SK32", 2), ("SK59", 3), ("SK37", 1), ("SK63", 2)],
    "p12": [("SK32", 3), ("SK30", 3), ("SK31", 3), ("SK35", 2), ("SK36", 3), ("SK63", 3), ("SK64", 2), ("SK65", 2), ("SK44", 2), ("SK73", 2), ("SK74", 3), ("SK18", 2)],
    "p13": [("SK37", 4), ("SK81", 3), ("SK82", 3), ("SK83", 3), ("SK42", 2), ("SK71", 2), ("SK41", 3), ("SK27", 2)],
    "p14": [("SK37", 3), ("SK81", 2), ("SK82", 2), ("SK83", 2), ("SK41", 2), ("SK27", 1)],
}

# 每个新成员一条画像摘要（真实感）
SUMMARIES = {
    "p5": "平台研发组组长，CSPM 平台后端负责人；主导 gRPC 接口与微服务拆分，负责 3.2.0 版本的后端交付。",
    "p6": "CSPM 平台后端开发，负责资产台账与任务调度模块，熟悉 Go 与 Python 自动化脚本。",
    "p7": "前端体验组组长，负责云安全平台 3.2 控制台前端架构，推进 Vue 3 + TypeScript 组件库建设。",
    "p8": "前端开发，负责控制台页面与可视化组件，参与设计系统与交互走查。",
    "p9": "检测引擎组组长，负责 IAM/CIEM 与云防火墙检测规则，主导 60+ 条 CSPM 检查项的落地。",
    "p10": "安全研究，负责 WAF 与云原生安全检测项验证，输出多项规则与基线。",
    "p11": "测试验证组组长，负责自动化测试框架与性能测试，覆盖 CSPM 核心检查项回归。",
    "p12": "交付实施，负责客户现场部署、升级与运维支持，熟悉 Linux/监控/CI-CD。",
    "p13": "产品规划组组长，负责云安全平台需求分析与版本规划，推动敏捷迭代落地。",
    "p14": "产品经理，负责需求池梳理与项目跟进，参与等保合规基线产品化。",
}

skills_by_id = {s["id"]: s for s in d["skills"]}
people_by_id = {p["id"]: p for p in d["people"]}


def make_entry(sid, L, day="2026-12-20", extra_ev=None, self_=0, leader=0, status="verified"):
    name = skills_by_id[sid]["name"]
    ev = [{"t": "简历", "d": day, "text": f"简历：具有 {name} 相关项目经历（{L} 级）"}]
    if extra_ev:
        ev.extend(extra_ev)
    e = {"level": L, "resumeLevel": L, "status": status, "ev": ev}
    if self_:
        e["self"] = self_
    if leader:
        e["leader"] = leader
    return e


for pid, name, role, title, gp, gt, org, team, load, email in NEW_PEOPLE:
    if pid in people_by_id:
        continue
    p = {
        "id": pid,
        "name": name,
        "role": role,
        "title": title,
        "load": load,
        "gradeP": gp,
        "gradeT": gt,
        "unit": "云安全管理事业部·" + team,
        "orgId": org,
        "email": email,
        "repo": "",
        "jixiaoAuth": "",
        "skills": {},
        "projects": [],
        "scoreHistory": [],
        "collect": {"summary": SUMMARIES.get(pid, ""), "summaryAt": "2026-12-20T10:00:00.000Z"},
    }
    for i, (sid, L) in enumerate(SKILL_PLAN[pid]):
        status = "verified"
        if i == len(SKILL_PLAN[pid]) - 1 and pid in ("p6", "p8", "p10", "p14"):
            status = "pending"
        ext = []
        if i < 2:
            nm = skills_by_id[sid]["name"]
            ext.append({"t": "Wiki", "d": day if False else "2026-12-18", "text": f"Wiki 文章《{name} 2026 Q4 总结》命中：{nm}"})
        e = make_entry(sid, L, extra_ev=ext, status=status)
        p["skills"][sid] = e
    d["people"].append(p)

# 现有 4 人：调整状态 / 自评 / 领导评（让人物画像更饱满）
for p in d["people"]:
    if p["id"] not in ("p1", "p2", "p3", "p4"):
        continue
    recalc_person(p)
    items = sorted(p["skills"].items(), key=lambda kv: -(kv[1].get("score") or 0))
    for idx, (sid, e) in enumerate(items):
        e.setdefault("self", 0)
        e.setdefault("leader", 0)
        # 状态：大部分认证，少部分待确认 / 自评
        if idx < 8:
            e["status"] = "verified"
        else:
            r = random.random()
            if e.get("status") == "pending" and r < 0.72:
                e["status"] = "verified"
            elif r < 0.05:
                e["status"] = "self"
    # 前 6 项自评 + 前 6 项领导评
    for sid, e in items[:6]:
        e["self"] = min(10, max(e.get("self") or 0, 5 + (hash(sid + "s") % 5)))
    for sid, e in items[:6]:
        e["leader"] = min(10, max(e.get("leader") or 0, 6 + (hash(sid + "l") % 5)))
    recalc_person(p)

# 新成员：给前 3 项加自评 / 前 5 项加领导评，并重算
for p in d["people"]:
    if p["id"] in people_by_id:
        continue
    items = sorted(p["skills"].items(), key=lambda kv: -(kv[1].get("score") or 0))
    for idx, (sid, e) in enumerate(items):
        if idx < 3:
            e["self"] = 6 + (idx % 3)
        if idx < 5 and p["role"] != "qa":
            e["leader"] = 7 + (idx % 3)
    recalc_person(p)

# ---------------- 5. 天赋树 aspirations（目标等级 > 当前等级） ----------------


def set_asp(p, sid, target, by, note, at):
    e = p["skills"].get(sid)
    cur = (e or {}).get("level") or 0
    t = max(target, cur + 1)
    if t > 5:
        return
    p.setdefault("aspirations", {})[sid] = {"targetLevel": t, "by": by, "note": note, "at": at}


ASP = {
    "p1": [("SK16", 4, "self", "补齐 CIEM 权限治理规则与验证", "2026-12-18"), ("SK44", 4, "leader", "3.2.0 云原生检测需要 K8s 深度", "2026-12-20"), ("SK42", 4, "self", "云原生安全架构是下阶段重点", "2026-12-15")],
    "p2": [("SK42", 4, "self", "想往云原生安全架构方向发展", "2026-12-16"), ("SK24", 4, "leader", "IAM 过度授权检测需要体系化", "2026-12-19")],
    "p3": [("SK38", 4, "self", "自动化测试框架能力提升", "2026-12-17"), ("SK40", 3, "leader", "性能测试覆盖核心场景", "2026-12-21")],
    "p4": [("SK35", 3, "self", "补齐 SRE 稳定性方法", "2026-12-14"), ("SK44", 3, "leader", "交付需要 K8s 部署能力", "2026-12-18")],
    "p5": [("SK04", 4, "self", "Rust 用于高性能采集组件", "2026-12-16"), ("SK55", 4, "leader", "微服务治理需要更体系化", "2026-12-20")],
    "p7": [("SK77", 4, "self", "TypeScript 全面替换 JS", "2026-12-17"), ("SK79", 4, "leader", "React 生态能力补齐", "2026-12-19")],
    "p9": [("SK42", 4, "self", "云原生安全架构是核心方向", "2026-12-15")],
    "p11": [("SK40", 3, "leader", "性能测试能力提升", "2026-12-20")],
    "p12": [("SK73", 3, "self", "可观测性体系落地", "2026-12-18")],
    "p13": [("SK82", 4, "self", "产品设计与体验", "2026-12-16")],
}
for pid, lst in ASP.items():
    p = people_by_id.get(pid) or next((x for x in d["people"] if x["id"] == pid), None)
    if not p:
        continue
    for sid, target, by, note, at in lst:
        set_asp(p, sid, target, by, note, at)

# ---------------- 6. 项目 ----------------
proj = next((x for x in d["projects"] if x["id"] == "P-NEW1"), None)
if proj:
    proj["team"] = ["p1", "p2", "p5", "p7", "p9", "p11"]
    proj["status"] = "进行中"
    proj["createdAt"] = "2026-10-08"

NEW_PROJECTS = [
    {
        "id": "P-CLOUD1",
        "name": "CSPM 2.0.0 云原生流量采集",
        "status": "进行中",
        "description": "云原生流量采集组件（Rust + Go），支持东西向流量与 gRPC 双向流；目标是把采集性能提升 3 倍以上。",
        "need": [{"skill": "SK03", "min": 3, "count": 2}, {"skill": "SK04", "min": 3, "count": 1}, {"skill": "SK20", "min": 3, "count": 1}, {"skill": "SK44", "min": 2, "count": 1}, {"skill": "SK18", "min": 2, "count": 1}],
        "team": ["p1", "p4", "p5"],
        "createdAt": "2026-08-05",
    },
    {
        "id": "P-CIEM",
        "name": "CIEM 过度授权治理",
        "status": "进行中",
        "description": "多云 IAM 过度授权检测：AWS / 阿里云 / 华为云的角色、策略与权限边界分析，覆盖 30+ 检查项。",
        "need": [{"skill": "SK24", "min": 3, "count": 1}, {"skill": "SK41", "min": 2, "count": 1}, {"skill": "SK16", "min": 2, "count": 1}, {"skill": "SK18", "min": 2, "count": 1}, {"skill": "SK38", "min": 2, "count": 1}],
        "team": ["p2", "p9", "p11"],
        "createdAt": "2026-09-12",
    },
    {
        "id": "P-FE",
        "name": "云安全平台 3.2 控制台前端重构",
        "status": "进行中",
        "description": "云安全平台 3.2 控制台前端架构升级：Vue 3 + TypeScript 组件库，统一图表与交互规范。",
        "need": [{"skill": "SK53", "min": 3, "count": 2}, {"skill": "SK77", "min": 3, "count": 1}, {"skill": "SK80", "min": 2, "count": 1}, {"skill": "SK71", "min": 2, "count": 1}],
        "team": ["p7", "p8", "p1"],
        "createdAt": "2026-10-20",
    },
    {
        "id": "P-COMP",
        "name": "等保合规基线 2.0",
        "status": "规划中",
        "description": "等保 2.0 合规基线产品化：把合规要求转成可执行的检查项，支持一键体检与整改建议。",
        "need": [{"skill": "SK26", "min": 3, "count": 1}, {"skill": "SK27", "min": 3, "count": 1}, {"skill": "SK41", "min": 2, "count": 2}],
        "team": [],
        "createdAt": "2026-12-10",
    },
    {
        "id": "P-AI",
        "name": "AI 安全智能体预研",
        "status": "预研",
        "description": "面向云安全运营的 AI 智能体预研：告警研判、检查项生成、对话式排障。",
        "need": [{"skill": "SK39", "min": 3, "count": 1}, {"skill": "SK72", "min": 2, "count": 2}, {"skill": "SK75", "min": 2, "count": 1}, {"skill": "SK52", "min": 2, "count": 1}],
        "team": ["p1", "p2", "p9", "p13"],
        "createdAt": "2026-11-18",
    },
]
existing_proj_ids = {x["id"] for x in d["projects"]}
for pr in NEW_PROJECTS:
    if pr["id"] not in existing_proj_ids:
        d["projects"].append(pr)

# 人员 projects 字段补上参与项目
for pr in d["projects"]:
    for pid in pr.get("team", []) or []:
        p = next((x for x in d["people"] if x["id"] == pid), None)
        if p is not None:
            p.setdefault("projects", [])
            if pr["id"] not in p["projects"]:
                p["projects"].append(pr["id"])

# ---------------- 7. 绩效闭环完整数据 ----------------
p1 = next(x for x in d["people"] if x["id"] == "p1")
jx = p1.get("jixiao") or {}

norm_ind = lambda lst: [
    {"title": (x.get("title") or "").strip(), "content": x.get("content") or "", "weight": x.get("weight") or x.get("proportion") or 0, **({"type": x["type"]} if x.get("type") else {})}
    for x in (lst or [])
]

my_ind = norm_ind(jx.get("myIndicators")) or [
    {"title": "CSPM 3.2 产品研发", "weight": 30, "type": "WorkResult", "content": "1、CSPM 整体框架与通用能力设计；2、CSPM 3.2.0 开发与缺陷修复；3、按计划提测上线。"},
    {"title": "CSC 按计划高质量发布", "weight": 25, "type": "WorkResult", "content": "1、CSC 模块设计与开发；2、CSC 智能体设计与开发。"},
    {"title": "其他工作稳步推进", "weight": 25, "type": "WorkResult", "content": "1、AI 智能体预研；2、TC 相关工作与单元测试；3、校招面试。"},
    {"title": "日常管理规范、工时考勤", "weight": 10, "type": "ProcessManagement", "content": "1、主持晨会与组内技术交流；2、按时填写日报周报。"},
    {"title": "学习成长", "weight": 10, "type": "ProcessManagement", "content": "1、AI 新功能预研；2、K8s、云原生安全、AI 知识学习。"},
]
sup_ind = norm_ind(jx.get("superiorIndicators")) or [
    {"title": "CSMP 按时高质量完成研发任务", "weight": 20, "type": "WorkResult", "content": "1、CSMP 2.0.6 SP3 版本按计划完成研发任务并发布；2、完成 2.0.6 SP4 需求评审。"},
    {"title": "CSC 按时高质量完成研发任务", "weight": 20, "type": "WorkResult", "content": "1、CSC 2.0.2 SP7 版本按计划完成研发任务；2、CI/CD 自动化部署容器化改造。"},
    {"title": "CSPM 按时高质量完成研发任务", "weight": 20, "type": "WorkResult", "content": "1、CSPM 3.2.0 版本按研发计划完成 Q4 研发任务；2、12 月底前完成 3.2.0 版本发布。"},
    {"title": "质量目标", "weight": 15, "type": "WorkResult", "content": "1、质量事件 T0 故障 0 起；2、提测通过率 ≥ 90%；3、系统测试缺陷密度下降 15%。"},
    {"title": "内部运营效率提升和流程改进", "weight": 15, "type": "ProcessManagement", "content": "1、团队日均有效工时稳定在 10.5 小时以上；2、持续完善 DevOps 流程。"},
    {"title": "人才培养和学习成长", "weight": 10, "type": "ProcessManagement", "content": "1、持续关注 AI 前沿动态；2、双周例行技术分享。"},
]

d["perf"] = {
    "period": "2026 年度 Q4 绩效考核",
    "periodId": 83,
    "status": "考核完成 · 待反馈",
    "superior": jx.get("superior") or "李京",
    "stages": [
        {"k": "goal", "name": "目标制定", "status": "done", "desc": "上级指标 6 条 → 我的指标 5 条，指标审核通过"},
        {"k": "process", "name": "过程管理", "status": "done", "desc": "8 次过程记录 · 14 条证据 · 2 次中期沟通"},
        {"k": "review", "name": "考核", "status": "done", "desc": "自评 4.6 · 上级评 4.5 · 360° 3 位协作方"},
        {"k": "retro", "name": "反馈与改进", "status": "doing", "desc": "绩效面谈已完成 · 3 条领导反馈 · 天赋树对齐"},
    ],
    "superiorIndicators": sup_ind,
    "myIndicators": my_ind,
    "checkins": [
        {"date": "2026-10-12", "stage": "目标制定", "text": "完成目标制定：6 条上级指标 → 5 条我的指标，权重确认", "state": "done"},
        {"date": "2026-10-15", "stage": "目标制定", "text": "指标审核通过，进入考核期", "state": "done"},
        {"date": "2026-11-06", "stage": "过程管理", "text": "11 月过程记录：工时 152h，证据 5 条（CSPM 3.2 开发、CIEM 规则）", "state": "done"},
        {"date": "2026-11-25", "stage": "过程管理", "text": "中期沟通（1 对 1）：确认 CSPM 3.2.0 提测节点，调整 K8s 检测优先级", "state": "done"},
        {"date": "2026-12-08", "stage": "过程管理", "text": "12 月过程记录：工时 168h，证据 6 条（云原生检测、AI 智能体预研）", "state": "done"},
        {"date": "2026-12-22", "stage": "过程管理", "text": "第二次中期沟通：补齐天赋树目标（CIEM → L4、K8s → L4）", "state": "done"},
        {"date": "2027-01-03", "stage": "考核", "text": "自评完成：5 条指标自评得分 4.6", "state": "done"},
        {"date": "2027-01-05", "stage": "考核", "text": "上级评完成：4.5 分，360° 环评 3 位协作方已回收", "state": "done"},
        {"date": "2027-01-08", "stage": "反馈与改进", "text": "绩效面谈完成：确认 2027 成长目标与改进计划", "state": "done"},
    ],
    "workEvidence": [
        {"d": "2026-12-22", "tag": "工时系统", "text": "CSPM 3.2.0 云原生检测模块开发（工时 32h）"},
        {"d": "2026-12-19", "tag": "GitLab", "text": "feat(cspm): 新增 K8s CIS 基线检查项 12 条"},
        {"d": "2026-12-16", "tag": "Wiki", "text": "《CSPM 3.2.0 云原生检测设计》"},
        {"d": "2026-12-12", "tag": "Jira", "text": "CSPMPROD-3900 IAM 过度授权检测项验证"},
        {"d": "2026-12-05", "tag": "工时系统", "text": "CIEM 规则引擎重构（工时 24h）"},
        {"d": "2026-11-28", "tag": "GitLab", "text": "refactor(ciem): 策略解析器支持 AWS/阿里云 IAM"},
        {"d": "2026-11-20", "tag": "Wiki", "text": "《AI 智能体在云安全运营中的应用预研》"},
        {"d": "2026-11-12", "tag": "Jira", "text": "CSPMPROD-3725 OCI 云防火墙详情页命中次数显示"},
        {"d": "2026-10-30", "tag": "工时系统", "text": "CSPM 3.2.0 需求评审与架构设计（工时 20h）"},
        {"d": "2026-10-21", "tag": "项目", "text": "CSPM 3.2.0 架构设计评审通过"},
    ],
    "skillSuggestions": [
        {"id": "sg1", "from": "「CSPM 3.2.0 云原生检测设计」", "to": "SK44 Kubernetes", "conf": 0.91, "status": "pending"},
        {"id": "sg2", "from": "「CIEM 规则引擎重构」", "to": "SK16 CIEM", "conf": 0.88, "status": "pending"},
        {"id": "sg3", "from": "「AI 智能体预研」", "to": "SK72 Agent", "conf": 0.84, "status": "pending"},
        {"id": "sg4", "from": "「CSPM 3.2.0 架构设计评审」", "to": "SK71 技术方案", "conf": 0.79, "status": "confirmed"},
        {"id": "sg5", "from": "「K8s CIS 基线检查项」", "to": "SK51 kube-bench", "conf": 0.74, "status": "confirmed"},
        {"id": "sg6", "from": "「TC 委员会 PHP 语言组」", "to": "SK01 PHP", "conf": 0.66, "status": "rejected"},
    ],
    "gaps": [
        {"skill": "SK16", "text": "CIEM", "now": 3, "target": 4},
        {"skill": "SK44", "text": "Kubernetes", "now": 3, "target": 4},
        {"skill": "SK42", "text": "云原生安全架构", "now": 3, "target": 4},
    ],
    "nextGoals": [
        "CSPM 3.2.0 按期发布，云原生检测覆盖 30+ 检查项",
        "补齐 CIEM 权限治理规则与验证能力（CIEM L3 → L4）",
        "主导 1 次云原生安全技术分享并沉淀 Wiki 文章",
        "完成 K8s 安全（CIS / kube-bench）体系化实践（Kubernetes L3 → L4）",
    ],
    "retroNote": "2026Q4 面谈要点：① 亮点：CSPM 3.2.0 云原生检测按期提测，CIEM 规则引擎重构完成；② 不足：跨团队协作的节奏感、K8s 深度不足；③ 下期方向：CIEM 权限治理与云原生安全架构两个 L4 目标，配合导师制与技术分享。",
    "totalHours": 486,
    "hoursRange": "2026-10 ~ 2026-12",
    "review": {
        "self": {"state": "done", "score": 4.6, "at": "2027-01-03", "text": "5 条指标完成度较高，重点在 CSPM 3.2 与 CIEM 规则，K8s 深度需补强。"},
        "leader": {"state": "done", "score": 4.5, "at": "2027-01-05", "text": "整体交付质量好，架构能力强；建议下阶段补齐 K8s 深度与跨团队协同。"},
        "peers": {"state": "done", "invited": 3},
        "itemScores": [
            {"self": 4.8, "leader": 4.7},
            {"self": 4.5, "leader": 4.4},
            {"self": 4.3, "leader": 4.2},
            {"self": 4.6, "leader": 4.5},
            {"self": 4.4, "leader": 4.3},
        ],
        "result": "A",
    },
    "feedback": [
        {"id": "FB001", "at": "2027-01-06", "by": "manager", "to": "p1", "toName": "袁兀", "text": "CSPM 3.2.0 的云原生检测交付质量很高，下季度把 K8s 安全体系补成体系化方案，并把 CIEM 过度授权规则沉淀为可复用检查项。", "skill": "SK44", "targetLevel": 4},
        {"id": "FB002", "at": "2027-01-06", "by": "manager", "to": "p1", "toName": "袁兀", "text": "建议每两周输出一次技术分享 / Wiki，把个人经验沉淀为团队资产。", "skill": "SK71", "targetLevel": 4},
        {"id": "FB003", "at": "2027-01-07", "by": "manager", "to": "p2", "toName": "张伟", "text": "IAM 过度授权检测需要更强的规则体系，建议下季度把 CIEM 的规则覆盖到 30+ 条。", "skill": "SK24", "targetLevel": 4},
    ],
}

# ---------------- 8. 战略规划 ----------------
d["strategyPlans"] = [
    {
        "id": "PLAN1",
        "title": "2027 云安全管理事业部能力提升规划",
        "orgId": "ORG174",
        "period": "2027 年度",
        "status": "进行中",
        "items": [
            {"skill": "SK42", "role": "sec", "targetLevel": 3, "targetCount": 3, "action": "培训", "note": "云原生安全架构专项培训", "state": "进行中"},
            {"skill": "SK44", "role": "backend", "targetLevel": 3, "targetCount": 2, "action": "项目", "note": "CSPM 3.2.0 云原生检测项目实战", "state": "进行中"},
            {"skill": "SK77", "role": "frontend", "targetLevel": 3, "targetCount": 2, "action": "培训", "note": "TypeScript 组件库改造", "state": "未开始"},
            {"skill": "SK38", "role": "qa", "targetLevel": 3, "targetCount": 2, "action": "导师", "note": "自动化测试框架与用例复盘", "state": "未开始"},
            {"skill": "SK81", "role": "pm", "targetLevel": 3, "targetCount": 2, "action": "培训", "note": "项目管理方法论", "state": "未开始"},
        ],
        "createdAt": "2026-12-20",
        "createdBy": "hrbp",
    },
    {
        "id": "PLAN2",
        "title": "云原生安全能力专项（2027 H1）",
        "orgId": "ORG180",
        "period": "2027 H1",
        "status": "进行中",
        "items": [
            {"skill": "SK42", "role": "sec", "targetLevel": 3, "targetCount": 2, "action": "培训", "note": "检测引擎组云原生安全架构提升", "state": "进行中"},
            {"skill": "SK44", "role": "sec", "targetLevel": 3, "targetCount": 2, "action": "项目", "note": "K8s CIS 检查项落地", "state": "未开始"},
        ],
        "createdAt": "2026-12-22",
        "createdBy": "coe",
    },
]

# ---------------- 9. JD 技能标签 + 公司 ----------------
JD_COMPANIES = ["奇安信", "启明星辰", "绿盟科技", "安恒信息", "天融信"]
JD_SKILLS_BY_TITLE = {
    "信安能力-AI 安全架构师": ["AI 安全", "大模型", "云安全架构", "安全合规", "零信任"],
    "系统软件架构师（工业）": ["系统架构", "Linux", "容器", "Kubernetes", "Go"],
    "FDE架构师-云安全 （北/深/杭）": ["云安全", "AWS", "Azure", "CSPM", "Kubernetes", "客户交付"],
    "行业云架构师-杭州/北京": ["云安全", "多云", "合规", "等保", "零信任"],
    "云安全开发工程师，架构设计(A145093)": ["Go", "CSPM", "IAM", "CIEM", "Docker", "Kubernetes", "AWS"],
    "AI Native安全技术架构师": ["大模型", "AI 安全", "Agent", "提示工程", "云安全"],
    "安全网关资深技术架构师": ["WAF", "防火墙", "网关", "高可用", "网络"],
    "大模型解决方案架构师-广/深/京/杭/沪/湘..": ["大模型", "Agent", "解决方案", "AI 安全"],
    "信创改造架构师": ["信创", "Linux", "ARM", "容器", "迁移"],
    "高级AI应用架构师": ["大模型", "Agent", "RAG", "Python"],
    "架构师": ["系统架构", "微服务", "高可用", "Linux"],
    "超算互联网架构师（北京）(J14611)": ["HPC", "网络", "Kubernetes", "Linux"],
    "Java架构师（深圳）": ["Java", "微服务", "MySQL", "Redis", "高并发"],
    "资深后端架构师+外资+5点下班+P8+年龄放宽": ["Go", "架构设计", "微服务", "云原生"],
    "系统软件架构师": ["系统架构", "Linux", "C/C++", "容器"],
}
for i, j in enumerate(d.get("jds", [])):
    j["company"] = j.get("company") or JD_COMPANIES[i % len(JD_COMPANIES)]
    if not j.get("skills"):
        j["skills"] = JD_SKILLS_BY_TITLE.get(j.get("title"), ["云安全", "Linux", "容器"])
    if not j.get("salary"):
        j["salary"] = ["30-50K·14薪", "40-60K", "25-40K·15薪", "50-80K", "35-55K"][i % 5]

# ---------------- 10. skillCandidates：审核一部分 ----------------
for c in d.get("skillCandidates", []):
    nm = c.get("name", "")
    if nm in ("Neo4j", "OPA"):
        c["status"] = "approved"
        c["reviewedAt"] = "2026-12-29"
    elif nm in ("Rego 策略规则开发",):
        c["status"] = "rejected"
        c["reviewedAt"] = "2026-12-29"

# ---------------- 11. 账号：manager / hrbp / coe ----------------
def make_user(uid, username, role, person_id, password):
    salt = hashlib.sha256((username + "salt").encode()).hexdigest()[:16]
    h = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32).hex()
    return {"id": uid, "username": username, "role": role, "personId": person_id, "salt": salt, "hash": h, "createdAt": "2026-12-26T08:00:00.000Z"}

existing_users = {u["username"] for u in d["users"]}
if "manager" not in existing_users:
    d["users"].append(make_user("u6", "manager", "manager", "p5", "manager123"))
if "hrbp" not in existing_users:
    d["users"].append(make_user("u7", "hrbp", "hrbp", None, "hrbp123"))
if "coe" not in existing_users:
    d["users"].append(make_user("u8", "coe", "coe", None, "coe123"))

# ---------------- 12. 审计日志补几条（让审计页丰富） ----------------
now = "2026-12-30T08:30:00.000Z"
extra_audits = [
    {"id": "Aseed001", "at": "2026-12-28T09:12:00.000Z", "actor": "coe", "action": "skill.verify", "target": "SK44", "detail": "Kubernetes 技能标准已认证"},
    {"id": "Aseed002", "at": "2026-12-28T09:20:00.000Z", "actor": "coe", "action": "skill.verify", "target": "SK41", "detail": "云安全 技能标准已认证"},
    {"id": "Aseed003", "at": "2026-12-28T10:05:00.000Z", "actor": "hrbp", "action": "strategy.plan.create", "target": "PLAN1", "detail": "2027 云安全管理事业部能力提升规划 · 5 项"},
    {"id": "Aseed004", "at": "2026-12-29T14:00:00.000Z", "actor": "manager", "action": "skill.rate", "target": "p1/SK44", "detail": "leader=9"},
    {"id": "Aseed005", "at": "2026-12-29T14:10:00.000Z", "actor": "manager", "action": "skill.aspire", "target": "p1/SK44", "detail": "{\"targetLevel\":4,\"by\":\"leader\"}"},
    {"id": "Aseed006", "at": "2026-12-29T15:00:00.000Z", "actor": "manager", "action": "perf.feedback.add", "target": "p1", "detail": "Kubernetes：CSPM 3.2.0 的云原生检测交付质量很高"},
    {"id": "Aseed007", "at": "2026-12-29T16:00:00.000Z", "actor": "admin", "action": "jd.analyze", "target": "", "detail": "15 条 JD · 技能 24 · 岗位 4"},
    {"id": "Aseed008", "at": "2026-12-30T09:00:00.000Z", "actor": "admin", "action": "plugins.install", "target": "onet", "detail": "O*NET 31.1 离线基准"},
]
d["audits"] = extra_audits + (d.get("audits") or [])

# ---------------- 13. 保存 ----------------
json.dump(d, open(PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("done. people:", len(d["people"]), "skills:", len(d["skills"]), "projects:", len(d["projects"]), "users:", len(d["users"]), "plans:", len(d["strategyPlans"]))
