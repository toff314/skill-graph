import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
body = s[:s.find("## 参考文献")]
seen = []
for m in re.finditer(r"\[(\d+)\]", re.sub(r"`[^`]*`", "", body)):
    n = m.group(1)
    if n not in seen: seen.append(n)
print(seen)
