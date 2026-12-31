import re
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.md"
s = open(p, encoding="utf-8").read()
mapping = {"1":"1","2":"2","3":"3","6":"4","4":"5","5":"6","7":"7","9":"8","10":"9","8":"10"}
def repl(m):
    n = m.group(1)
    return "[" + mapping.get(n, n) + "]"
# only in body before "## 参考文献"
idx = s.find("## 参考文献")
body, tail = s[:idx], s[idx:]
body2 = re.sub(r"\[(\d+)\]", repl, body)
print("citations in body:", re.findall(r"\[\d+\]", body2))
s = body2 + tail
# replace reference list block
new_refs = """## 参考文献

[1] 赵晨. 数字人力资源管理[M]. 北京: 中国人民大学出版社, 2024. ISBN 978-7-300-32916-1.

[2] 赵晨. 数字人力资源管理: 10 个专题课程讲义[Z]. 北京: 北京邮电大学经济管理学院, 2026.

[3] ULRICH D. Human Resource Champions: The Next Agenda for Adding Value and Delivering Results[M]. Boston: Harvard Business School Press, 1997.

[4] 马海刚, 彭剑锋. HR+三支柱: 人力资源管理转型升级与实践创新[M]. 北京: 中国人民大学出版社, 2017.

[5] BERSIN J. HR 2030 Vision: Framework[EB/OL]. 2025.

[6] 加里·德斯勒. 人力资源管理: 第16版[M]. 刘昕, 译. 北京: 中国人民大学出版社, 2024.

[7] 华为. 华为数字化转型之道[M]. 北京: 机械工业出版社, 2022.

[8] MCCLELLAND D C. Testing for competence rather than for "intelligence"[J]. American Psychologist, 1973, 28(1): 1-14.

[9] O\\*NET OnLine[EB/OL]. https://www.onetonline.org/, 2026-12-30.

[10] KAPLAN R S, NORTON D P. The balanced scorecard: measures that drive performance[J]. Harvard Business Review, 1992, 70(1): 71-79.

---

## 附录 A 补充界面截图"""
start = s.find("## 参考文献")
end = s.find("## 附录 A 补充界面截图")
s = s[:start] + new_refs + s[end+len("## 附录 A 补充界面截图"):]
open(p, "w", encoding="utf-8").write(s)
print("rewrote refs")
print(re.findall(r"\[\d+\]", s[s.find("## 参考文献"):])[:20])
