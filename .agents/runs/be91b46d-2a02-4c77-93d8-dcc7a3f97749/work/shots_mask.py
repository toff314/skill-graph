# -*- coding: utf-8 -*-
import json, os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:19090"
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))

names = [p["name"] for p in db["people"]] + ["李京"]
companies = sorted({(x.get("company") or "") for x in db["jds"]} - {"", "BOSS直聘"})
usernames = ["yuanwu", "zhangwei", "guoxian", "caoqinghua", "manager", "hrbp", "coe", "admin"]
tokens = sorted(set(names + usernames + companies + ["奇安信", "qianxin", "袁"]), key=len, reverse=True)
print("tokens:", len(tokens))

MASK_JS = """
(tokens) => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let changed = 0;
  for (const n of nodes) {
    let v = n.nodeValue;
    if (!v) continue;
    const orig = v;
    for (const t of tokens) {
      if (t && v.includes(t)) v = v.split(t).join("\u2588".repeat(Math.max(2, t.length)));
    }
    v = v.replace(/https?:\/\/[^\s]+/g, "https://\u2588\u2588\u2588\u2588\u2588\u2588");
    v = v.replace(/\\b\\d{1,3}(\\.\\d{1,3}){3}(:\\d+)?\\b/g, "\u2588\u2588.\u2588\u2588.\u2588\u2588.\u2588\u2588");
    v = v.replace(/[\\w.+-]+@[\\w.-]+\\.\\w+/g, "\u2588\u2588@\u2588\u2588");
    if (v !== orig) { n.nodeValue = v; changed++; }
  }
  // 简历画像整块模糊（含公司、职位、奖项、证书、专利）
  let blurred = 0;
  document.querySelectorAll(".card").forEach((c) => {
    const h = c.querySelector("h3");
    if (h && h.innerText.includes("简历画像")) { c.style.filter = "blur(5px)"; blurred++; }
  });
  return {changed, blurred};
}
"""

tok_admin = [t for t, v in db["sessions"].items() if v.get("userId") == "u1"][0]
tok_emp = [t for t, v in db["sessions"].items() if v.get("userId") == "u2"][0]

pages = [
    ("/overview", "01-overview.png", None),
    ("/team?tab=heatmap", "04-team-heatmap.png", "sel"),
    ("/team?tab=graph", "05-team-graph.png", None),
    ("/team?tab=strategy", "06-team-strategy.png", None),
    ("/team?tab=plan", "07-team-plan.png", None),
    ("/team?tab=review", "08-team-review.png", None),
    ("/staffing", "09-staffing.png", None),
    ("/performance", "10-performance-goal.png", None),
    ("/performance", "11-performance-process.png", "process"),
    ("/performance", "12-performance-review.png", "review"),
    ("/performance", "13-performance-retro.png", "retro"),
    ("/jobs", "14-jobs.png", None),
    ("/jobs?tab=jd", "15-jobs-jd.png", None),
    ("/jobs?tab=dictionary", "16-jobs-dictionary.png", None),
    ("/jobs?tab=grade", "17-jobs-grade.png", None),
    ("/system", "18-system-plugins.png", None),
    ("/system?tab=llm", "19-system-llm.png", None),
    ("/system?tab=users", "20-system-users.png", None),
    ("/system?tab=audit", "22-system-audit.png", None),
]

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_admin)
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append((m.type, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(("pageerror", str(e))))

    def shoot(pg, url, name, act, after_mask=None):
        pg.goto(BASE + url); pg.wait_for_timeout(1100)
        if act == "sel":
            pg.select_option("select >> nth=0", "云安全"); pg.wait_for_timeout(400)
        elif act == "process":
            pg.locator(".loop-card", has_text="过程管理").click(); pg.wait_for_timeout(400)
        elif act == "review":
            pg.locator(".loop-card", has_text="考核").first.click(); pg.wait_for_timeout(400)
        elif act == "retro":
            pg.locator(".loop-card", has_text="反馈与改进").click(); pg.wait_for_timeout(400)
        r = pg.evaluate(MASK_JS, tokens)
        pg.screenshot(path=os.path.join(OUT, name), full_page=True)
        print(name, r)

    for url, name, act in pages:
        shoot(pg, url, name, act)
    ctx.close()

    ctx2 = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx2.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_emp)
    pg2 = ctx2.new_page()
    shoot(pg2, "/profile", "02-profile-skill-tree.png", None)
    shoot(pg2, "/profile?tab=interest", "03-profile-interest.png", None)
    ctx2.close()
    b.close()
print("errors:", len(errors), errors[:3])
