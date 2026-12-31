# -*- coding: utf-8 -*-
from docx import Document
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.docx"
d = Document(p)
txt = "\n".join(x.text for x in d.paragraphs) + "\n" + "\n".join(c.text for t in d.tables for row in t.rows for c in row.cells)
import re
for k in ["75 项", "109 条"]:
    for m in re.finditer(k, txt):
        print("..", txt[max(0,m.start()-70):m.start()+60].replace("\n"," "));
