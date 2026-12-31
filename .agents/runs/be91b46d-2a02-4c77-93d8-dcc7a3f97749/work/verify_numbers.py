import json
from collections import Counter
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
skills = {s["id"]: s for s in d["skills"]}
# 1. status counts
c = Counter()
for p in d["people"]:
    for e in p["skills"].values():
        c[e.get("status")] += 1
print("status:", c, "total", sum(c.values()))
# status may be on person.skill entry or on nested "st"
st2 = Counter()
for p in d["people"]:
    for e in p["skills"].values():
        st2[(e.get("verified"), e.get("self"), e.get("rated"))] += 1
print("sample entry keys:", list(next(iter(d["people"][0]["skills"].values())).keys()))
# 2. ONET refs
onet = [s["name"] for s in d["skills"] if s.get("refs")]
print("refs count:", len(onet), onet[:10])
# 3. perf
perf = d.get("perf") or {}
print("perf keys:", list(perf.keys())[:20])
print("perf.hours", perf.get("hours"), "checkins", len(perf.get("checkins") or []))
# 4. jd stats
jd = d.get("jd") or {}
print("jd keys", list(jd.keys())[:10], "count", len(jd.get("items") or jd.get("posts") or []))
# 5. game achievements / tasks
print([k for k in d.keys()])
