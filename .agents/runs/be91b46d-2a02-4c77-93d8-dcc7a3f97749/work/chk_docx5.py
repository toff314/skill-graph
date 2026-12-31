# -*- coding: utf-8 -*-
from docx import Document
d = Document(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.docx")
txt = "\n".join(p.text for p in d.paragraphs)
for t in d.tables:
    for r in t.rows:
        txt += "\n" + " | ".join(c.text for c in r.cells)
for kw in ["98.9%", "193 条", "247 条", "317 条关系", "8989", "300 条", "软技能评估", "未评估", "2399.5", "548 条"]:
    print(kw, "->", txt.count(kw))
for kw in ["83%（74/89）", "179 条已认证", "233 条", "534 条", "8457", "2321.5", "288 条"]:
    print("OLD", kw, "->", txt.count(kw))
