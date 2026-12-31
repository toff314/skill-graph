import json
from playwright.sync_api import sync_playwright
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok = [t for t, v in db["sessions"].items() if v.get("userId") == "u2"][0]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1400, "height": 900})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.goto("http://localhost:19090/profile", wait_until="networkidle"); pg.wait_for_timeout(1200)
    print("script:", pg.evaluate("() => [...document.scripts].map(s=>s.src).join(',')"))
    txt = pg.evaluate("() => document.body.innerText")
    print("contains 未评估:", "未评估" in txt, "| 软技能 group:", "软技能" in txt)
    b.close()
