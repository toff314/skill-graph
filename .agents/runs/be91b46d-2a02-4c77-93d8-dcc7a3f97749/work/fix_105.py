base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
for fn in ["04-论文-数字人力资源管理优化方案.md", "03-数据与截图索引.md", "01-系统贡献与创新点.md", "README-交付说明.md"]:
    p = base + "\\" + fn
    s = open(p, encoding="utf-8").read()
    n = s.count("104 条")
    s = s.replace("104 条", "105 条")
    open(p, "w", encoding="utf-8").write(s)
    print(fn, n)
p = base + r"\00-系统优缺点与问题诊断.md"
s = open(p, encoding="utf-8").read()
s = s.replace("审计日志 104 条", "审计日志 105 条")
open(p, "w", encoding="utf-8").write(s)
p = base + r"\05-审稿意见-review-paper.md"
s = open(p, encoding="utf-8").read()
s = s.replace("本次重拍期间 neo4j 自动同步又写了一条审计（103→104），已把正文定为 104 并重拍；若之后再启动服务，数字可能再 +1，需重核。",
              "重拍期间 neo4j 自动同步又写了一条审计（103→104）；后又因服务重启再 +1，正文/截图已统一为 **105 条**（最终）。若之后再启动服务，数字可能再 +1，需重核。")
open(p, "w", encoding="utf-8").write(s)
print("done")
