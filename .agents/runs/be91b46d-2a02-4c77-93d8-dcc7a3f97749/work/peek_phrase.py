import re
base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
p = base + r"\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
i = s.find("通过 10 个")
print(repr(s[i-20:i+120]))
