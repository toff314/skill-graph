# -*- coding: utf-8 -*-
import json,re
from playwright.sync_api import sync_playwright
BASE="http://localhost:19090"
db=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok=[t for t,v in db["sessions"].items() if v.get("userId")=="u1"][0]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    ctx=b.new_context(viewport={"width":1600,"height":1000})
    ctx.add_init_script("localStorage.setItem('sg.token','%s')"%tok)
    pg=ctx.new_page()
    pg.goto(BASE+"/team?tab=strategy"); pg.wait_for_timeout(1500)
    t=pg.inner_text("body")
    for line in t.split("\n"):
        if "Neo4j" in line or "节点" in line or "关系" in line:
            print("LINE:", line[:200])
