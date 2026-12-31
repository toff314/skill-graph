META = {
    "name": "course-summary",
    "description": "并行总结数字人力资源管理 10 个专题 PPT 文本，写摘要文件并提取逐字引文",
    "phases": [
        {"title": "Read & Summarize", "detail": "每个专题一个 agent，读文本 → 写 summary-XX.md → 返回结构化摘要"},
    ],
    "max_concurrency": 4,
}

WORK = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\course"

FILES = [
    ("01", "专题1 数字化时代人力资源管理思维(3).txt"),
    ("02", "专题2 人力资源三支柱(5).txt"),
    ("03", "专题3 职位分析与职位评价(1).txt"),
    ("04", "专题4 基于职位的薪酬管理(3).txt"),
    ("05", "专题5 目标导向的绩效管理(2).txt"),
    ("06", "专题6 人才画像开发(4).txt"),
    ("07", "专题7 数字技术赋能招聘(4).txt"),
    ("08", "专题8 面向未来的数字化人才开发(5).txt"),
    ("09", "专题9 数字化人力分析(5).txt"),
    ("10", "专题10 人力资源SaaS系统(5).txt"),
]

SCHEMA = {
    "type": "object",
    "properties": {
        "file": {"type": "string"},
        "themes": {"type": "array", "items": {"type": "string"}},
        "quotes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"text": {"type": "string"}, "page": {"type": "string"}},
                "required": ["text", "page"],
            },
        },
        "project_links": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["file", "themes", "quotes", "project_links"],
}

TEMPLATE = """你是课程资料整理助手。任务：通读一篇《数字人力资源管理》课程 PPT 的文本提取稿（由 pypdf 从 PDF 提取，含页码标记 `===== PAGE N =====`），写出结构化摘要文件。

输入文件（UTF-8 文本）：{infile}
输出文件（用 WriteFile 写入，UTF-8 Markdown）：{outfile}

背景：用户是北京邮电大学《数字人力资源管理》课程的学生，正在写结课作业——为自己参与开发的 SkillGraph 系统（技能图谱 / 岗位技能矩阵 / 排兵布阵 / 绩效闭环 / 游戏化 / 插件化数据源 / HRBP 战略视角 / O*NET 等）写一份「数字人力资源管理优化方案」论文。论文需要大量引用本课程 PPT 的理论、模型、数字和案例。

要求：
1. 通读全文（可分多次读），提炼该专题的：章节结构、核心概念与框架（逐条列出模型的要素/维度）、关键数字/比例/时间、案例（公司名 + 做了什么 + 结果数据）、老师强调的观点（含"讲师观点"、"警惕"、"关键"等表述）。
2. 摘出 8–15 条**逐字原文短句**（每条 15–60 字，必须与原文完全一致、不得改写，带页码），用于论文引文核验；优先摘录定义句、论断句、数字句。
3. 写出「与 SkillGraph 项目的关联点」3–6 条（例如：该理论如何支撑技能图谱/绩效闭环/游戏化设计）。
4. 将以上内容写到输出文件（Markdown，≤250 行），并在最终 JSON 返回 file（输出文件路径）、themes（5–10 条主题词/要点）、quotes（上文逐字引文数组，text 必须与原文逐字一致，page 为页码数字字符串如 "3"）、project_links（3–6 条）。
5. 引文必须逐字可回查——写完 quotes 后自行核对原文是否包含该字符串（可再读文件确认）。不得编造原文没有的数字或案例。

注意：文件路径含中文，直接使用上面的绝对路径。"""


def make_prompt(idx, name):
    return TEMPLATE.format(
        infile=WORK + "\\" + name,
        outfile=WORK + "\\summary-" + idx + ".md",
    )


results = await parallel(
    [
        (lambda i=i, n=n: agent(make_prompt(i, n), {"schema": SCHEMA, "label": "专题 " + i, "phase": "Read & Summarize"}))
        for i, n in FILES
    ]
)

ok = 0
for i, r in enumerate(results):
    if r:
        ok += 1
        log(FILES[i][0] + " ok: " + str(len(r.get("quotes", []))) + " quotes -> " + r.get("file", ""))
    else:
        log(FILES[i][0] + " FAILED")

return {"ok": ok, "total": len(FILES)}
