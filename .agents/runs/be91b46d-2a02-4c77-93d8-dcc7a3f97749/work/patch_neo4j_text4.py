# -*- coding: utf-8 -*-
import io, sys
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = io.open(p, encoding="utf-8").read()
for old, new in [
    ("最近一次 101 节点 / 303 关系，2026-12-31 12:06", "最近一次 115 节点 / 303 关系，2026-12-31 12:37"),
    ("「已自动同步到 Neo4j：101 节点 / 303 关系（12:06）」", "「已自动同步到 Neo4j：115 节点 / 303 关系（12:37）」"),
]:
    c = s.count(old); print(c, old[:40])
    if c != 1: sys.exit(1)
    s = s.replace(old, new)
io.open(p, "w", encoding="utf-8").write(s)
print("ok")
