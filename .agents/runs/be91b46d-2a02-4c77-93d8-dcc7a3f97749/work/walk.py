# -*- coding: utf-8 -*-
"""界面走查：遍历全部页面 / tab，收集标题、行数、空态、控制台错误并截图到 work/walk/。"""
import json, os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:19090"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "walk")
os.makedirs(OUT, exist_ok=True)
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))

def token_of(uid):
    for k, v in db["sessions"].items():
        if v.get("userId") == uid:
            return k
    raise SystemExit("no session for " + uid)

tok_admin = token_of("u1")
tok_emp = token_of("u2")

# (name, url, action)
ADMIN_PAGES = [
    ("01-overview", "/overview", None),
    ("02-profile", "/profile", None),
    ("03-interest", "/profile?tab=interest", None),
    ("04-heatmap", "/team?tab=heatmap", None),
    ("05-graph", "/team?tab=graph", None),
    ("06-strategy", "/team?tab=strategy", None),
    ("07-plan", "/team?tab=plan", None),
    ("08-review", "/team?tab=review", None),
    ("09-staffing", "/staffing", None),
    ("10-perf-goal", "/performance", None),
    ("11-perf-process", "/performance", "process"),
    ("12-perf-review", "/performance", "review"),
    ("13-perf-retro", "/performance", "retro"),
    ("14-jobs", "/jobs", None),
    ("15-jobs-jd", "/jobs?tab=jd", None),
    ("16-jobs-dict", "/jobs?tab=dictionary", None),
    ("17-jobs-grade", "/jobs?tab=grade", None),
    ("18-jobs-onet-baseline", "/jobs?tab=onet", None),
    ("19-jobs-onet-anchors", "/jobs?tab=onet", "onet-anchors"),
    ("20-sys-plugins", "/system?tab=plugins", None),
    ("21-sys-llm", "/system?tab=llm", None),
    ("22-sys-users", "/system?tab=users", None),
    ("23-sys-org", "/system?tab=org", None),
    ("24-sys-audit", "/system?tab=audit", None),
]
EMP_PAGES = [
    ("e01-overview", "/overview", None),
    ("e02-profile", "/profile", None),
    ("e03-interest", "/profile?tab=interest", None),
    ("e04-heatmap", "/team?tab=heatmap", None),
]


def inspect(pg):
    return pg.evaluate(
        """() => {
        const q = (s) => document.querySelector(s);
        const h1 = q("h1") ? q("h1").innerText.trim() : "";
        const tabs = [...document.querySelectorAll(".tabs .tab-btn")].map((b) => b.innerText.trim() + (b.classList.contains("active") ? "*" : ""));
        const rows = document.querySelectorAll("table tbody tr").length;
        const cards = document.querySelectorAll(".card").length;
        const empties = [...document.querySelectorAll(".empty")].map((e) => e.innerText.trim()).filter(Boolean).slice(0, 3);
        const bodyLen = (document.body.innerText || "").trim().length;
        return { h1, tabs, rows, cards, empties, bodyLen };
    }"""
    )


def run(ctx, pages, tag, results, errors):
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append((tag, "console", m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append((tag, "pageerror", str(e))))
    for name, url, act in pages:
        errors.clear()
        r = pg.goto(BASE + url)
        pg.wait_for_timeout(1200)
        if act == "process":
            pg.locator(".loop-card", has_text="过程管理").click()
            pg.wait_for_timeout(500)
        elif act == "review":
            pg.locator(".loop-card", has_text="考核").first.click()
            pg.wait_for_timeout(500)
        elif act == "retro":
            pg.locator(".loop-card", has_text="反馈与改进").click()
            pg.wait_for_timeout(500)
        elif act == "onet-anchors":
            pg.locator(".tab-btn", has_text="技能锚点候选").click()
            pg.wait_for_timeout(900)
        info = inspect(pg)
        pg.screenshot(path=os.path.join(OUT, name + ".png"), full_page=True)
        info["name"] = name
        info["status"] = r.status if r else None
        info["errors"] = list(errors)
        results.append(info)
        print(name, "| status", info["status"], "| h1:", info["h1"][:40].replace("\n", " "), "| rows", info["rows"], "| cards", info["cards"],
              "| tabs", ",".join(info["tabs"])[:120], "| empty", info["empties"], "| ERR", len(info["errors"]))
    pg.close()


results = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_admin)
    run(ctx, ADMIN_PAGES, "admin", results, [])
    ctx.close()
    ctx2 = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx2.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_emp)
    run(ctx2, EMP_PAGES, "emp", results, [])
    ctx2.close()
    b.close()

json.dump(results, open(os.path.join(HERE, "walk-report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
bad = [r for r in results if r["errors"]]
print("\n== pages with errors:", len(bad))
for r in bad:
    print(" -", r["name"], r["errors"][:3])
