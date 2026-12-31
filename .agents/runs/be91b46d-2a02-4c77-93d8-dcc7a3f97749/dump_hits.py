# -*- coding: utf-8 -*-
import io, re
base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
files = ["00-系统优缺点与问题诊断.md","01-系统贡献与创新点.md","03-数据与截图索引.md","04-论文-数字人力资源管理优化方案.md","README-交付说明.md"]
pat = re.compile(r"75|109|114|48|23 项|7 类|7 大|7 个类|99%|74/75|61 |61 个|61 项|228|101 节点|101 个|In Demand|Hot|覆盖率|认证")
out = []
for f in files:
    lines = io.open(base + "\\" + f, encoding="utf-8").read().split("\n")
    for i, l in enumerate(lines, 1):
        if pat.search(l):
            out.append(f"{f}:{i}: {l.strip()[:400]}")
io.open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\num_hits.txt","w",encoding="utf-8").write("\n".join(out))
print(len(out))
