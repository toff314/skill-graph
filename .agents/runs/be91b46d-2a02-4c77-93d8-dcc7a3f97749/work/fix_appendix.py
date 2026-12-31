import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
# find the appendix A table block
start = s.find("## 附录 A 补充界面截图")
end = s.find("## 附录 B 主要术语表")
seg = s[start:end]
items = re.findall(r"\|\s*(图 A-\d+[^|]*?)\s*\|\s*\n\|---\|---\|\s*\n\|\s*!\[[^\]]*\]\(([^)]+)\)\s*\|", seg)
print(len(items), items[:3])
out = ["## 附录 A 补充界面截图\n"]
for title, path in items:
    out.append("\n**%s**\n" % title.strip())
    out.append("![%s](%s)\n" % (title.strip(), path))
seg2 = "".join(out)
s = s[:start] + seg2 + "\n" + s[end:]
open(p, "w", encoding="utf-8").write(s)
print("appendix rewritten")
