# -*- coding: utf-8 -*-
import json, re
from playwright.sync_api import sync_playwright
BASE="http://localhost:19090"
db=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok=[t for t,v in db["sessions"].items() if v.get("userId")=="u1"][0]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    ctx=b.new_context(viewport={"width":1600,"height":1000},device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token','%s')"%tok)
    pg=ctx.new_page()
    for url in ["/system?tab=llm","/system","/jobs?tab=jd","/system?tab=audit"]:
        pg.goto(BASE+url); pg.wait_for_timeout(800)
        t=pg.evaluate("document.body.innerText")
        sens=[x for x in t.split("\n") if ("http" in x or "@" in x or "key" in x.lower() or "token" in x.lower() or "密码" in x)]
        print("==",url, "lines:", len(t.split("\n")))
        for x in sens[:20]: print("   ", x[:160])
    ctx.close(); b.close()
