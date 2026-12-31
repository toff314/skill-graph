# -*- coding: utf-8 -*-
import io, re
base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
files = ["00-系统优缺点与问题诊断.md","01-系统贡献与创新点.md","03-数据与截图索引.md","04-论文-数字人力资源管理优化方案.md","README-交付说明.md"]
pat = re.compile(r"O\\?\*NET|锚点|Hot|In Demand")
out = []
for f in files:
    lines = io.open(base + "\\" + f, encoding="utf-8").read().split("\n")
    for i, l in enumerate(lines, 1):
        if pat.search(l):
            out.append(f"{f}:{i}: {l.strip()}")
io.open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\net_hits.txt","w",encoding="utf-8").write("\n".join(out))
print(len(out))
