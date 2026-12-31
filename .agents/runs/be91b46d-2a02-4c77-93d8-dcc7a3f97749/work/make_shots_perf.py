# -*- coding: utf-8 -*-
# 只重拍 4 张绩效截图（带绩效内容模糊）
import re, io

src = io.open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\shots_mask2.py", encoding="utf-8").read()
i = src.index("pages = [")
j = src.index("errors = []")
perf_pages = '''pages = [
    ("/performance", "10-performance-goal.png", None),
    ("/performance", "11-performance-process.png", "process"),
    ("/performance", "12-performance-review.png", "review"),
    ("/performance", "13-performance-retro.png", "retro"),
]

'''
out = src[:i] + perf_pages + src[j:]
io.open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\shots_perf.py", "w", encoding="utf-8").write(out)
print("written")
