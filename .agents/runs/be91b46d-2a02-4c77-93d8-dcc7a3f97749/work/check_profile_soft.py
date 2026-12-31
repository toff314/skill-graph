# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright
BASE = "http://localhost:19090"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok_emp = [t for t, v in db["sessions"].items() if v.get("userId") == "u2"][0]
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_emp)
    pg = ctx.new_page()
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE + "/profile"); pg.wait_for_timeout(1500)
    titles = pg.locator(".tg-title").all_inner_texts()
    print("groups:", len(titles))
    for t in titles:
        print("  ", t.replace("\n", " | "))
    soft = pg.locator(".tg", has_text="软技能")
    print("软技能 nodes:", soft.locator(".sk-node").count(), "pending:", soft.locator(".sk-node.pending").count())
    print("pending first:", soft.locator(".sk-node.pending").first.inner_text().replace("\n", " "))
    soft.locator(".sk-node.pending").first.click(); pg.wait_for_timeout(400)
    print("toast:", pg.locator(".toast, .toast-item").first.inner_text() if pg.locator(".toast, .toast-item").count() else "(none)")
    # 点已评估的软技能看证据链
    soft.locator(".sk-node:not(.pending)").first.click(); pg.wait_for_timeout(500)
    print("evidence h3:", pg.locator(".card h3", has_text="证据链").first.inner_text().replace("\n", " ")[:160])
    b.close()
print("errors:", len(errs), errs[:3])
