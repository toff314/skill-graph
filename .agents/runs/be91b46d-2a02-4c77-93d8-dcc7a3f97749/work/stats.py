import json
from collections import Counter
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
print("people", len(d["people"]), "skills", len(d["skills"]), "projects", len(d["projects"]), "jds", len(d["jds"]), "orgs", len(d["orgs"]), "users", len(d["users"]), "plans", len(d["strategyPlans"]), "xpEvents", len(d["xpEvents"]), "audits", len(d["audits"]))
print("roles", Counter(p.get("role") for p in d["people"]))
print("cats", Counter(s.get("cat") for s in d["skills"]))
print("skill verified", sum(1 for s in d["skills"] if s.get("verified")))
lv = Counter(); st = Counter(); sc = []
for p in d["people"]:
    for sid, e in p["skills"].items():
        lv[e.get("level",0)] += 1; st[e.get("status")] += 1; sc.append(e.get("score",0))
print("levels", dict(sorted(lv.items())))
print("status", dict(st))
print("score sum", round(sum(sc),1), "avg", round(sum(sc)/len(sc),1), "max", max(sc))
print("per person skills:", {p["name"]: len(p["skills"]) for p in d["people"]})
print("top 8 by score:", sorted([(p["name"], sid, e.get("score"), e.get("level")) for p in d["people"] for sid,e in p["skills"].items()], key=lambda x: -x[2])[:8])
print("projects:", [(p["name"], p["status"], len(p.get("need",[])), len(p.get("team",[]))) for p in d["projects"]])
print("xpEvents by source:", Counter(e.get("source") for e in d["xpEvents"]))
print("aspir", sum(1 for p in d["people"] if p.get("aspirations")), sum(len(p.get("aspirations") or {}) for p in d["people"]))
print("perf feedback", len(d["perf"].get("feedback", [])))
print("audits by action:", Counter(a.get("action") for a in d["audits"]).most_common(12))
