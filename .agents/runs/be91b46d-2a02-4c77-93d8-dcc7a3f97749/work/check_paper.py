import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
cn = len(re.findall(r"[\u4e00-\u9fff]", s))
print("total chars", len(s), "chinese chars", cn)
print("headings:", len(re.findall(r"^#{1,3} ", s, re.M)))
# quote check
import json
q = json.load(open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\course\quotes.json", encoding="utf-8"))
allq = []
for k, vs in q.items():
    for v in vs: allq.append((k, v["text"]))
# we check which course-quote strings appear in paper
used = [x for x in allq if x[1].strip() in s]
print("course quotes appearing in paper:", len(used))
for k,t in used[:40]: print("  ", k, t[:50])
# images referenced exist?
import os
for m in re.findall(r"\]\(([^)]+\.png)\)", s):
    fp = os.path.join(os.path.dirname(p), m)
    if not os.path.exists(fp): print("MISSING", m)
print("image refs:", len(re.findall(r"\]\(([^)]+\.png)\)", s)))
