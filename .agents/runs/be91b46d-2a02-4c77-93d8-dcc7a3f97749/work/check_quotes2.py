import re, glob, os
paper = open(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md", encoding="utf-8").read()
src = ""
for f in glob.glob(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\course\专题*.txt"):
    src += open(f, encoding="utf-8").read()
norm = lambda s: re.sub(r"\s+", "", s)
nsrc = norm(src)
# quoted spans followed by [2] within 10 chars
cands = re.findall(r'"([^"]{6,80})"\s*\[2\]', paper) + re.findall(r'「([^」]{6,80})」', paper)
bad = []
good = []
for c in cands:
    if norm(c) in nsrc: good.append(c)
    else: bad.append(c)
print("good", len(good), "bad", len(bad))
for b in bad: print("  BAD:", b[:100])
