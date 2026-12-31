# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright
BASE = "http://localhost:19090"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
tok = [t for t, v in db["sessions"].items() if v.get("userId") == "u1"][0]
os_errors = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok)
    pg = ctx.new_page()
    pg.on("console", lambda m: os_errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: os_errors.append(str(e)))
    pg.goto(BASE + "/jobs?tab=dictionary"); pg.wait_for_timeout(1200)
    # 类型筛选下拉 → 技能
    sels = pg.locator("select")
    print("selects:", sels.count())
    for i in range(sels.count()):
        opts = sels.nth(i).locator("option").all_inner_texts()
        print(i, opts[:12])
    sels.nth(1).select_option("技能"); pg.wait_for_timeout(500)
    rows = pg.locator("tbody tr")
    print("rows after 类型=技能:", rows.count())
    print("first row:", rows.first.inner_text().replace("\n", " | ")[:160])
    # 点一行，看详情
    rows.nth(14).click(); pg.wait_for_timeout(400)
    print("detail h3:", pg.locator(".card h3").first.inner_text()[:120])
    # 打开新增弹窗看类型选项
    pg.locator("button", has_text="新增技能").click(); pg.wait_for_timeout(400)
    print("modal selects:", pg.locator(".modal select, .dialog select, form select").count())
    pg.close(); ctx.close(); b.close()
print("errors:", len(os_errors), os_errors[:3])
