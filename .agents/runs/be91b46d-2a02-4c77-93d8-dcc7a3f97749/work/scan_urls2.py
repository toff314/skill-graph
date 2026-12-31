# -*- coding: utf-8 -*-
import json, re
from playwright.sync_api import sync_playwright
BASE="http://localhost:19090"
db=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok=[t for t,v in db["sessions"].items() if v.get("userId")=="u1"][0]
tok_emp=[t for t,v in db["sessions"].items() if v.get("userId")=="u2"][0]
routes=["/overview","/team?tab=heatmap","/team?tab=graph","/team?tab=strategy","/team?tab=plan","/team?tab=review","/staffing","/performance","/jobs","/jobs?tab=jd","/jobs?tab=dictionary","/jobs?tab=grade","/system","/system?tab=llm","/system?tab=users","/system?tab=audit"]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    ctx=b.new_context(viewport={"width":1600,"height":1000},device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token','%s')"%tok)
    pg=ctx.new_page()
    for url in routes:
        pg.goto(BASE+url); pg.wait_for_timeout(700)
        t=pg.evaluate("document.body.innerText")
        urls=set(re.findall(r"https?://[^\s\u4e00-\u9fff]+", t))
        ips=set(re.findall(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", t))
        q=t.lower().count("qianxin"); at=t.count("@")
        if urls or ips or q or at: print(url, "| urls:", list(urls)[:5], "| ips:", list(ips), "| qianxin:", q, "| @:", at)
    ctx.close()
    ctx2=b.new_context(viewport={"width":1600,"height":1000},device_scale_factor=1.5)
    ctx2.add_init_script("localStorage.setItem('sg.token','%s')"%tok_emp)
    pg2=ctx2.new_page()
    for url in ["/profile","/profile?tab=interest"]:
        pg2.goto(BASE+url); pg2.wait_for_timeout(900)
        t=pg2.evaluate("document.body.innerText")
        urls=set(re.findall(r"https?://[^\s\u4e00-\u9fff]+", t)); ips=set(re.findall(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", t))
        print(url, "urls", list(urls)[:5], "ips", list(ips), "qianxin", t.lower().count("qianxin"), "@", t.count("@"))
    ctx2.close(); b.close()
