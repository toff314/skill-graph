import json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
for p in d["people"]:
    asp = p.get("aspirations") or {}
    if asp:
        print(p["id"], p["name"], {k: (v["targetLevel"], p["skills"].get(k,{}).get("level")) for k,v in asp.items()})
# some stats: skills with status self?
from collections import Counter
c = Counter()
for p in d["people"]:
    for s in p["skills"].values(): c[s.get("status")] += 1
print(c)
print("p1 has SK42?", "SK42" in d["people"][0]["skills"])
print("p1 skills count", len(d["people"][0]["skills"]))
