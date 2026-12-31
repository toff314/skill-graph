# -*- coding: utf-8 -*-
import io, sys
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\README-交付说明.md"
s = io.open(p, encoding="utf-8").read()
for old, new in [("**论文成稿（Word，58 页）**", "**论文成稿（Word，59 页）**"), ("Word 58 页", "Word 59 页"), ("docx 58 页", "docx 59 页")]:
    c = s.count(old); print(c, old)
    if c != 1: sys.exit(1)
    s = s.replace(old, new)
io.open(p, "w", encoding="utf-8").write(s)
print("ok")
