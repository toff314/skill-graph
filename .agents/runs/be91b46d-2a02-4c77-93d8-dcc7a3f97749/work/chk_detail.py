# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok = [t for t, v in db["sessions"].items() if v.get("userId") == "u1"][0]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.goto("http://localhost:19090/jobs?tab=dictionary"); pg.wait_for_timeout(1200)
    pg.locator("tbody tr").first.click(); pg.wait_for_timeout(500)
    print(pg.evaluate("() => { const h=[...document.querySelectorAll('.card h3')].find(x=>x.textContent.includes('SK01')); return h ? h.innerHTML : 'not found'; }"))
    b.close()
