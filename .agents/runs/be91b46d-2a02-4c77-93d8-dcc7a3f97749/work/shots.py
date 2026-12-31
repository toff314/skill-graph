# -*- coding: utf-8 -*-
import json, os, time, urllib.request
from playwright.sync_api import sync_playwright

BASE = "http://localhost:19090"
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots"
os.makedirs(OUT, exist_ok=True)


def token(u, p):
    req = urllib.request.Request(
        BASE + "/api/auth/login",
        data=json.dumps({"username": u, "password": p}).encode(),
        headers={"Content-Type": "application/json"},
    )
    return json.load(urllib.request.urlopen(req))["data"]["token"]


def make_ctx(browser, tok, width=1600, height=1000):
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    return ctx


errors = []


def run(pg, url, name, wait=1300, after=None):
    pg.on("console", lambda m: errors.append((name, m.type, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append((name, "pageerror", str(e))))
    pg.goto(BASE + url)
    pg.wait_for_timeout(wait)
    if after:
        after(pg)
        pg.wait_for_timeout(600)
    path = os.path.join(OUT, name)
    pg.screenshot(path=path, full_page=True)
    print("shot", name)


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)

    # ---------- admin ----------
    t_admin = token("admin", "admin123")
    ctx = make_ctx(b, t_admin)
    pg = ctx.new_page()
    run(pg, "/overview", "01-overview.png")
    run(pg, "/team?tab=heatmap", "04-team-heatmap.png", after=lambda x: x.select_option("select >> nth=0", "云安全"))
    run(pg, "/team?tab=graph", "05-team-graph.png")
    run(pg, "/team?tab=strategy", "06-team-strategy.png")
    run(pg, "/team?tab=plan", "07-team-plan.png")
    run(pg, "/team?tab=review", "08-team-review.png")
    run(pg, "/staffing", "09-staffing.png")
    run(pg, "/performance", "10-performance-goal.png")
    run(pg, "/performance", "11-performance-process.png", after=lambda x: x.locator(".loop-card", has_text="过程管理").click())
    run(pg, "/performance", "12-performance-review.png", after=lambda x: x.locator(".loop-card", has_text="考核").first.click())
    run(pg, "/performance", "13-performance-retro.png", after=lambda x: x.locator(".loop-card", has_text="反馈与改进").click())
    run(pg, "/jobs", "14-jobs.png")
    run(pg, "/jobs?tab=jd", "15-jobs-jd.png")
    run(pg, "/jobs?tab=dictionary", "16-jobs-dictionary.png")
    run(pg, "/jobs?tab=grade", "17-jobs-grade.png")
    run(pg, "/system", "18-system-plugins.png")
    run(pg, "/system?tab=llm", "19-system-llm.png")
    run(pg, "/system?tab=users", "20-system-users.png")
    run(pg, "/system?tab=org", "21-system-org.png")
    run(pg, "/system?tab=audit", "22-system-audit.png")
    ctx.close()

    # ---------- employee (袁兀) ----------
    t_emp = token("yuanwu", "yuanwu123")
    ctx2 = make_ctx(b, t_emp)
    pg2 = ctx2.new_page()
    run(pg2, "/profile", "02-profile-skill-tree.png")
    run(pg2, "/profile?tab=interest", "03-profile-interest.png")
    ctx2.close()

    b.close()

print("errors:", len(errors))
for e in errors[:40]:
    print("  ", e)
