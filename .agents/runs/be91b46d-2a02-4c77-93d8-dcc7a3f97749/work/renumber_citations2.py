import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
ridx = s.find("## 参考文献")
body, rest = s[:ridx], s[ridx:]

# split code spans
parts = body.split("`")
seen = []
for i in range(0, len(parts), 2):
    for m in re.finditer(r"\[(\d+)\]", parts[i]):
        n = m.group(1)
        if n not in seen: seen.append(n)
print("order now:", seen)
mapping = {old: str(i + 1) for i, old in enumerate(seen)}
print("mapping:", mapping)

# reorder refs entries
entries = re.findall(r"^\[(\d+)\]\s+(.*)$", rest, re.M)
print("refs entries:", len(entries))
emap = {n: txt for n, txt in entries}
new_entries = []
for i, old in enumerate(seen):
    new_entries.append("[%d] %s" % (i + 1, emap[old]))
# rebuild rest
head = rest[:rest.find("[1] ")]
tail_after = rest[rest.find("---\n\n## 附录"):] if "---\n\n## 附录" in rest else ""
# safer: rebuild entire reference block from head + entries
appendix_idx = rest.find("---\n\n## 附录 A")
if appendix_idx < 0:
    appendix_idx = rest.find("## 附录 A")
refs_block = rest[:rest.find("[1] ")] + "\n\n".join(new_entries) + "\n\n" + rest[appendix_idx:]
# apply mapping to body non-code parts
def rep(m): return "[" + mapping.get(m.group(1), m.group(1)) + "]"
for i in range(0, len(parts), 2):
    parts[i] = re.sub(r"\[(\d+)\]", rep, parts[i])
body2 = "`".join(parts)
s2 = body2 + refs_block
open(p, "w", encoding="utf-8").write(s2)

# verify
parts2 = body2.split("`")
seen2 = []
for i in range(0, len(parts2), 2):
    for m in re.finditer(r"\[(\d+)\]", parts2[i]):
        if m.group(1) not in seen2: seen2.append(m.group(1))
print("after:", seen2)
print(s2[s2.find("## 参考文献"):s2.find("## 参考文献")+900])
