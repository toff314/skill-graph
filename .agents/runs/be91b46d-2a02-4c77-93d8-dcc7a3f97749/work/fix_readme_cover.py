# -*- coding: utf-8 -*-
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\README-交付说明.md"
lines = open(p, encoding="utf-8").read().split("\n")
for i, l in enumerate(lines):
    if "提交前需要你手动补两处" in l:
        lines[i] = "### 封面与目录"
        lines[i + 1] = "1. 封面学号 `2026080139`、专业 `网络安全` 已填（docx 直接改，已同步到 md 封面）。"
        break
open(p, "w", encoding="utf-8").write("\n".join(lines))
print("\n".join(lines[i - 1:i + 3]))
