# -*- coding: utf-8 -*-
import json, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from collections import defaultdict

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei"]
plt.rcParams["axes.unicode_minus"] = False
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\figures"
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
cat_lv = defaultdict(lambda: [0] * 6)
for p in d["people"]:
    for sid, e in p["skills"].items():
        sk = next((s for s in d["skills"] if s["id"] == sid), None)
        if not sk:
            continue
        cat_lv[sk["cat"]][e.get("level", 0)] += 1
cats = [c for c in d["categories"] if any(cat_lv[c][1:])]
lv_colors = ["#e2e8f0", "#e0e7ff", "#c7d2fe", "#a5b4fc", "#818cf8", "#4f46e5"]
fig, ax = plt.subplots(figsize=(10, 5.6), dpi=150)
bottom = [0] * len(cats)
for lv in range(6):
    vals = [cat_lv[c][lv] for c in cats]
    ax.bar(cats, vals, bottom=bottom, color=lv_colors[lv], label=("未掌握" if lv == 0 else "L%d" % lv), edgecolor="white")
    bottom = [b + v for b, v in zip(bottom, vals)]
ax.set_ylabel("技能条目数（人 × 技能）")
ax.set_title("14 名成员的能力等级分布（按类别）")
ax.legend(ncol=6, loc="upper right", fontsize=8.5, frameon=False)
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig(os.path.join(OUT, "fig02-level-distribution.png"), bbox_inches="tight")
plt.close()
print("cats", cats)
