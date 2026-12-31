import json
from playwright.sync_api import sync_playwright
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok = [t for t, v in db["sessions"].items() if v.get("userId") == "u1"][0]
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:19090/system"); pg.wait_for_timeout(1200)
    t = pg.evaluate("() => document.body.innerText")
    import re
    for line in t.split("\n"):
        if "已安装" in line or "Jira" in line or "插件" in line:
            print("|", line.strip()[:120])
    b.close()
print("errors:", len(errs), errs[:3])
