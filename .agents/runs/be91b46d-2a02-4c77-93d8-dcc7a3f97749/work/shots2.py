# -*- coding: utf-8 -*-
import json, os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:19090"
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
# 找一个 admin(u1) 的既有 token，避免登录再写一条审计
tok = None
for t, v in db["sessions"].items():
    if v.get("userId") == "u1":
        tok = t; break
print("token found:", bool(tok))

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append((m.type, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(("pageerror", str(e))))

    pg.goto(BASE + "/performance")
    pg.wait_for_timeout(1300)
    pg.locator(".loop-card", has_text="过程管理").click()
    pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(OUT, "11-performance-process.png"), full_page=True)
    print("shot 11")

    pg.goto(BASE + "/system?tab=audit")
    pg.wait_for_timeout(1300)
    pg.screenshot(path=os.path.join(OUT, "22-system-audit.png"), full_page=True)
    print("shot 22")
    ctx.close()
    b.close()
print("errors:", errors[:5], len(errors))
