import json
PATH = r"D:\work\skill-graph\server\data\db.json"
d = json.load(open(PATH, encoding="utf-8"))
pp = {p["id"]: p for p in d["people"]}
# p4 想升级 SRE（SK35）但当前没有该技能 → 补一条 level 0 的条目（天赋树可以指向尚未掌握的技能）
p4 = pp["p4"]
if "SK35" not in p4["skills"]:
    p4["skills"]["SK35"] = {"level": 0, "resumeLevel": 0, "status": "self", "ev": [], "self": 0, "leader": 0, "process": 0, "score": 0}
# 补一些 self 状态（自评已确认，待主管认证）
set_self = {"p1": 2, "p2": 1, "p3": 1, "p5": 1, "p7": 1, "p9": 1, "p11": 1, "p12": 1, "p13": 1}
for pid, k in set_self.items():
    p = pp[pid]
    items = sorted(p["skills"].items(), key=lambda kv: (kv[1].get("score") or 0))
    n = 0
    for sid, e in items:
        if n >= k: break
        if e.get("status") == "verified":
            e["status"] = "self"
            n += 1
json.dump(d, open(PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
from collections import Counter
c = Counter()
for p in d["people"]:
    for s in p["skills"].values(): c[s.get("status")] += 1
print(c)
