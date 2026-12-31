# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright
BASE="http://localhost:19090"
db=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok=[t for t,v in db["sessions"].items() if v.get("userId")=="u1"][0]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    ctx=b.new_context(viewport={"width":1600,"height":1000})
    ctx.add_init_script("localStorage.setItem('sg.token','%s')"%tok)
    pg=ctx.new_page()
    pg.goto(BASE+"/jobs?tab=onet"); pg.wait_for_timeout(1200)
    pg.locator(".tab-btn", has_text="运维/交付").click(); pg.wait_for_timeout(800)
    print("=== onet ops ==="); print(pg.inner_text("body")[300:4200])
    pg.locator(".tab-btn", has_text="技能锚点候选").click(); pg.wait_for_timeout(800)
    print("=== anchors ==="); print(pg.inner_text("body")[300:1800])
