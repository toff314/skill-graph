# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright
BASE="http://localhost:19090"
db=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok_admin=[t for t,v in db["sessions"].items() if v.get("userId")=="u1"][0]
tok_emp=[t for t,v in db["sessions"].items() if v.get("userId")=="u2"][0]
names=[p["name"] for p in db["people"]]+["李京"]
tokens=names+["admin","yuanwu","zhangwei","guoxian","caoqinghua","manager","hrbp","coe","奇安信","奇安信集团","当当网","阅文集团","小说阅读网","大白到家","@"]
pages=[("/overview",None),("/team?tab=heatmap","sel"),("/team?tab=graph",None),("/team?tab=strategy",None),("/team?tab=plan",None),("/team?tab=review",None),("/staffing",None),("/performance",None),("/performance","process"),("/performance","review"),("/performance","retro"),("/jobs",None),("/jobs?tab=jd",None),("/jobs?tab=dictionary",None),("/jobs?tab=grade",None),("/system",None),("/system?tab=llm",None),("/system?tab=users",None),("/system?tab=audit",None)]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    ctx=b.new_context(viewport={"width":1600,"height":1000},device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token','%s')"%tok_admin)
    pg=ctx.new_page()
    for url,act in pages:
        pg.goto(BASE+url); pg.wait_for_timeout(800)
        if act=="sel":
            pg.select_option("select >> nth=0","云安全"); pg.wait_for_timeout(300)
        elif act=="process":
            pg.locator(".loop-card",has_text="过程管理").click(); pg.wait_for_timeout(400)
        elif act=="review":
            pg.locator(".loop-card",has_text="考核").first.click(); pg.wait_for_timeout(400)
        elif act=="retro":
            pg.locator(".loop-card",has_text="反馈与改进").click(); pg.wait_for_timeout(400)
        t=pg.evaluate("document.body.innerText")
        hits={}
        for k in tokens:
            c=t.count(k)
            if c: hits[k]=c
        print(url, act, "=>", hits)
    ctx.close()
    # employee pages
    ctx2=b.new_context(viewport={"width":1600,"height":1000},device_scale_factor=1.5)
    ctx2.add_init_script("localStorage.setItem('sg.token','%s')"%tok_emp)
    pg2=ctx2.new_page()
    for url in ["/profile","/profile?tab=interest"]:
        pg2.goto(BASE+url); pg2.wait_for_timeout(900)
        t=pg2.evaluate("document.body.innerText")
        hits={k:t.count(k) for k in tokens if t.count(k)}
        print(url, "=>", hits)
    ctx2.close(); b.close()
