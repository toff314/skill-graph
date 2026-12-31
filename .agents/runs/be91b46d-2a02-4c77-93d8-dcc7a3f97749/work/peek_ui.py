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
    pg.goto(BASE+"/overview"); pg.wait_for_timeout(1200)
    t=pg.inner_text("body")
    print("=== overview ==="); print(t[:2500])
    pg.goto(BASE+"/jobs?tab=dictionary"); pg.wait_for_timeout(1200)
    print("=== dictionary ==="); print(pg.inner_text("body")[:1200])
