import json
from playwright.sync_api import sync_playwright
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok = [t for t, v in db["sessions"].items() if v.get("userId") == "u2"][0]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.goto("http://localhost:19090/profile"); pg.wait_for_timeout(1500)
    print(pg.evaluate("() => [...document.querySelectorAll('.tg')].map(g => g.querySelector('.tg-title') ? g.querySelector('.tg-title').innerText.replace(/\\n/g,' | ') : 'NO-TITLE').join('\\n')"))
    b.close()
