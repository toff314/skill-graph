# -*- coding: utf-8 -*-
import json, os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:19090"
OUT = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots"
db = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))

names = [p["name"] for p in db["people"]] + ["李京"]
companies = sorted({(x.get("company") or "") for x in db["jds"]} - {"", "BOSS直聘"})
usernames = ["yuanwu", "zhangwei", "guoxian", "caoqinghua", "manager", "hrbp", "coe", "admin"]
tokens = sorted(set(names + usernames + companies + ["奇安信", "qianxin", "袁", "QAX"]), key=len, reverse=True)
print("tokens:", len(tokens))

MASK_JS = r"""
(tokens) => {
  const BLK = "\u2588";
  const maskStr = (v) => {
    // 内部域名整段（qianxin-inc.cn）先于 token 处理
    v = v.replace(/[A-Za-z0-9.-]*qianxin-inc\.cn/g, "████████");
    for (const t of tokens) {
      if (t && v.includes(t)) v = v.split(t).join(BLK.repeat(Math.max(2, t.length)));
    }
    v = v.replace(/https?:\/\/[^\s]+/g, "https://██████");
    v = v.replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "██.██.██.██");
    v = v.replace(/[\w.+-]+@[\w.-]+\.\w+/g, "██@██");
    v = v.replace(/职级\s*P\d+\s*[/]\s*T\d+/g, "职级 ██ / ██");
    v = v.replace(/page\s+\d{4,}/g, "page ████");
    v = v.replace(/\bu[1-8]\b/g, "██");
    return v;
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let changed = 0;
  for (const n of nodes) {
    let v = n.nodeValue;
    if (!v) continue;
    const orig = v;
    v = maskStr(v);
    if (v !== orig) { n.nodeValue = v; changed++; }
  }
  // 头像里的姓名首字（.avatar）打成 █
  let avatars = 0;
  document.querySelectorAll(".avatar").forEach((el) => {
    if ((el.textContent || "").trim()) { el.textContent = BLK; avatars++; }
  });
  // 输入框的 value（如模型配置 baseUrl）不在文本节点里，单独处理
  let inputs = 0;
  document.querySelectorAll("input").forEach((inp) => {
    if (inp.type === "password") return;
    const orig = inp.value || "";
    if (!orig) return;
    const v = maskStr(orig);
    if (v !== orig) { inp.value = v; inputs++; }
  });
  // 简历画像整块模糊（含公司、职位、奖项、证书、专利）
  let blurred = 0;
  document.querySelectorAll(".card").forEach((c) => {
    const h = c.querySelector("h3");
    if (h && h.innerText.includes("简历画像")) { c.style.filter = "blur(5px)"; blurred++; }
  });
  return {changed, avatars, inputs, blurred};
}
"""

PERF_BLUR = r"""
(name) => {
  const BLK = "\u2588";
  let n = 0;
  const blur = (sel) => { document.querySelectorAll(sel).forEach((e) => { e.style.filter = "blur(5px)"; n++; }); };
  if (name === "10-performance-goal.png") {
    blur(".ind-head b"); blur(".ind-content"); blur(".ind .weight");
  } else if (name === "11-performance-process.png") {
    blur(".tl-text"); blur(".ev-row"); blur(".sugg-row .s-text");
  } else if (name === "12-performance-review.png") {
    blur(".grid-2.even > div > div.small"); blur(".ind");
  } else if (name === "13-performance-retro.png") {
    blur("textarea"); blur(".kv-row"); blur(".sugg-row .s-text"); blur(".ev-row > span:last-child");
  }
  return n;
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
    ("/jobs?tab=onet", "23-jobs-onet-baseline.png", "onet-ops"),
    ("/jobs?tab=onet", "24-jobs-onet-anchors.png", "onet-anchors"),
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

    def shoot(pg, url, name, act):
        pg.goto(BASE + url); pg.wait_for_timeout(1100)
        if act == "sel":
            pg.select_option("select >> nth=0", "云安全"); pg.wait_for_timeout(400)
        elif act == "process":
            pg.locator(".loop-card", has_text="过程管理").click(); pg.wait_for_timeout(400)
        elif act == "review":
            pg.locator(".loop-card", has_text="考核").first.click(); pg.wait_for_timeout(400)
        elif act == "retro":
            pg.locator(".loop-card", has_text="反馈与改进").click(); pg.wait_for_timeout(400)
        elif act == "onet-ops":
            pg.locator(".tab-btn", has_text="运维/交付").click(); pg.wait_for_timeout(700)
        elif act == "onet-anchors":
            pg.locator(".tab-btn", has_text="技能锚点候选").click(); pg.wait_for_timeout(900)
        r = pg.evaluate(MASK_JS, tokens)
        b = pg.evaluate(PERF_BLUR, name)
        r["perf_blur"] = b
        pg.screenshot(path=os.path.join(OUT, name), full_page=True)
        print(name, r)

    for url, name, act in pages:
        shoot(pg, url, name, act)
    ctx.close()

    ctx2 = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
    ctx2.add_init_script("localStorage.setItem('sg.token', '%s')" % tok_emp)
    pg2 = ctx2.new_page()
    pg2.on("console", lambda m: errors.append((m.type, m.text)) if m.type == "error" else None)
    pg2.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    shoot(pg2, "/profile", "02-profile-skill-tree.png", None)
    shoot(pg2, "/profile?tab=interest", "03-profile-interest.png", None)
    ctx2.close()
    b.close()
print("errors:", len(errors), errors[:3])
