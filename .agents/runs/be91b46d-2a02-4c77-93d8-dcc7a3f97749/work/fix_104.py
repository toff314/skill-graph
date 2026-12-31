base = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
files = ["04-论文-数字人力资源管理优化方案.md", "03-数据与截图索引.md", "01-系统贡献与创新点.md", "README-交付说明.md"]
for fn in files:
    p = base + "\\" + fn
    s = open(p, encoding="utf-8").read()
    n = s.count("103 条")
    s = s.replace("103 条", "104 条")
    open(p, "w", encoding="utf-8").write(s)
    print(fn, "103 条 ->", n)
