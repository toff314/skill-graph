import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
seen = []
for m in re.finditer(r"图 (\d+)", s):
    n = int(m.group(1))
    if n not in seen:
        seen.append(n)
print("first-appearance order:", seen)
mapping = {str(old): str(i + 1) for i, old in enumerate(seen)}
print("mapping:", mapping)
def rep(m):
    return "图 " + mapping.get(m.group(1), m.group(1))
s2 = re.sub(r"图 (\d+)", rep, s)
open(p, "w", encoding="utf-8").write(s2)
print("renumbered")
