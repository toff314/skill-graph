# -*- coding: utf-8 -*-
from docx import Document
d = Document(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.docx")
txt = "\n".join(p.text for p in d.paragraphs)
for t in d.tables:
    for r in t.rows:
        txt += "\n" + " | ".join(c.text for c in r.cells)
for kw in ["cat / type", "知识 20 / 技能 29", "288 条", "软件技能", "技术 40"]:
    print(kw, "->", txt.count(kw))
