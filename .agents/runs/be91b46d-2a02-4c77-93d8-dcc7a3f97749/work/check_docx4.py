# -*- coding: utf-8 -*-
from docx import Document
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.docx"
d = Document(p)
txt = "\n".join(x.text for x in d.paragraphs) + "\n" + "\n".join(c.text for t in d.tables for row in t.rows for c in row.cells)
for k in ["89 项", "149 条", "54 条", "228", "109 条", "48 条", "62 条", "99%", "74/75", "83%", "74/89", "75 项", "7 类", "8 类", "284"]:
    print(k, txt.count(k))
i = txt.find("不把 Hot Technology")
print("---", txt[i-100:i+200] if i>0 else "not found")
