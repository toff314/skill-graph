import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
i = s.find("## 附录 A 补充界面截图")
seg = s[i:]
# remove the duplicate bold caption lines before each appendix image
seg2, n = re.subn(r"\*\*(图 A-\d+[^*\n]*)\*\*\n\n!\[", "![", seg)
print("removed bold captions:", n)
seg2 = seg2.replace("![图 A-9 系统→组织架构（184 节点）](screenshots/21-system-org.png)",
                    "![图 A-9 系统→组织架构（184 节点，节选，组织名已打码）](screenshots/21-system-org.png)")
s = s[:i] + seg2
# in-text reference to 图 A-9? none expected; check
print("A-9 refs:", [m for m in re.findall(r"图 A-9[^\n]{0,30}", s)][:5])
open(p, "w", encoding="utf-8").write(s)

p2 = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\03-数据与截图索引.md"
s2 = open(p2, encoding="utf-8").read()
s2 = s2.replace("| 21 | `21-system-org.png` | 系统 → 组织架构 | 184 节点组织树 | 图 A-9 |",
                "| 21 | `21-system-org.png` | 系统 → 组织架构 | 组织树（**已打码**：组织名/上级/负责人/成员像素化；节选前约 30 行，原 184 节点 2400×13353） | 图 A-9 |")
open(p2, "w", encoding="utf-8").write(s2)
print("ok")
