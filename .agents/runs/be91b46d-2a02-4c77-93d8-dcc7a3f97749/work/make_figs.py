# -*- coding: utf-8 -*-
import json, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei"]
plt.rcParams["axes.unicode_minus"] = False

OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\figures"
os.makedirs(OUT, exist_ok=True)

d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))

# ---------- 1. 总体架构图 ----------
fig, ax = plt.subplots(figsize=(13, 8.2), dpi=150)
ax.set_xlim(0, 100)
ax.set_ylim(0, 112)
ax.axis("off")

layers = [
    ("用户层", "员工（RPG 冒险者） · 主管（养成者） · HRBP（指挥中心） · COE（标准治理） · 管理员",
     88, 10, "#eef2ff", "#4f46e5"),
    ("应用层", "概览 · 我的档案（技能树 / 天赋树）· 团队（技能地图 / 图谱 / 战略视角 / 战略规划）· 排兵布阵 · 绩效闭环 · 职位与技能 · 系统",
     68, 12, "#e0f2fe", "#0284c7"),
    ("领域层", "技能标准 1+3+4 · 岗位技能矩阵 · 证据链与评分 · 绩效闭环（目标/过程/考核/反馈）· HRBP 战略规划 · 游戏化（XP / 成就 / 任务）",
     48, 12, "#dcfce7", "#16a34a"),
    ("数据层", "技能词典 · 人员档案 · 项目与需求 · 目标与反馈 · 天赋树 · XP 事件 · 审计日志（JSON 存储，可平滑替换 PostgreSQL）",
     28, 12, "#fef3c7", "#b45309"),
    ("数据源插件层", "工时 tengyun · Wiki · GitLab · Jira · 绩效 jixiao · 简历 resume · BOSS 直聘 JD · O*NET 31.1 · 任职资格 grade · Neo4j",
     8, 12, "#f1f5f9", "#64748b"),
]
for name, desc, y, h, fc, ec in layers:
    ax.add_patch(FancyBboxPatch((3, y), 16, h, boxstyle="round,pad=0.4,rounding_size=1.5", fc=ec, ec=ec, lw=1))
    ax.text(11, y + h / 2, name, ha="center", va="center", color="white", fontsize=12, fontweight="bold")
    ax.add_patch(FancyBboxPatch((20, y), 77, h, boxstyle="round,pad=0.4,rounding_size=1.5", fc=fc, ec=ec, lw=1))
    ax.text(58.5, y + h / 2, desc, ha="center", va="center", color="#0f172a", fontsize=9.5, wrap=True)

for y in (87.5, 67.5, 47.5, 27.5):
    ax.annotate("", xy=(58.5, y - 7.5), xytext=(58.5, y + 0.5), arrowprops=dict(arrowstyle="-|>", lw=1.4, color="#94a3b8"))

ax.text(50, 106, "SkillGraph 五层架构：插件化数据源 → 技能标准底座 → 领域能力 → 应用视图 → 角色",
        ha="center", va="center", fontsize=13, fontweight="bold")
plt.tight_layout()
plt.savefig(os.path.join(OUT, "fig01-architecture.png"), bbox_inches="tight")
plt.close()

# ---------- 2. 技能等级分布（按类别堆叠） ----------
from collections import defaultdict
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
ax.set_title("14 名成员 75 项技能的能力等级分布（按类别）")
ax.legend(ncol=6, loc="upper right", fontsize=8.5, frameon=False)
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig(os.path.join(OUT, "fig02-level-distribution.png"), bbox_inches="tight")
plt.close()

# ---------- 3. 团队战力排行 ----------
import urllib.request
BASE = "http://localhost:19090"
def call(path, tok=None):
    req = urllib.request.Request(BASE + path, headers={"Authorization": "Bearer " + tok} if tok else {})
    return json.load(urllib.request.urlopen(req))["data"]

try:
    req = urllib.request.Request(BASE + "/api/auth/login", data=json.dumps({"username": "admin", "password": "admin123"}).encode(), headers={"Content-Type": "application/json"})
    tok = json.load(urllib.request.urlopen(req))["data"]["token"]
    st = call("/api/team/strategy", tok)
    teams = st["teams"]
except Exception as e:
    print("api fail, fallback", e)
    teams = []

if teams:
    names = [t["team"] for t in teams][::-1]
    vals = [t["strength"] for t in teams][::-1]
    fig, ax = plt.subplots(figsize=(10, 5.2), dpi=150)
    bars = ax.barh(names, vals, color="#6366f1")
    for b, v in zip(bars, vals):
        ax.text(v + 60, b.get_y() + b.get_height() / 2, str(v), va="center", fontsize=9)
    ax.set_xlabel("团队总战力（Σ成员技能分）")
    ax.set_title("云安全管理事业部团队战力排行（组织树聚合）")
    ax.spines[["top", "right"]].set_visible(False)
    plt.tight_layout()
    plt.savefig(os.path.join(OUT, "fig03-team-strength.png"), bbox_inches="tight")
    plt.close()

print("figures done", os.listdir(OUT))
