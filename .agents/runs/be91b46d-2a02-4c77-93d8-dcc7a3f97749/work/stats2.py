import json
d=json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
skills={s["id"]:s for s in d["skills"]}
def lvl(p,sid): return (p["skills"].get(sid) or {}).get("level",0) or 0
rows=[]
for r in d["roles"]:
    members=[p for p in d["people"] if p.get("role")==r["id"]]
    for sid,mn in d["roleReqs"].get(r["id"],[]):
        ok=sum(1 for p in members if lvl(p,sid)>=mn)
        if members and ok < len(members):
            rows.append((r["name"], skills[sid]["name"], mn, ok, len(members), ok/len(members)))
rows.sort(key=lambda x:(x[5], x[2]))
print("top gaps:")
for x in rows[:10]: print("  ", x)
# per role coverage
for r in d["roles"]:
    members=[p for p in d["people"] if p.get("role")==r["id"]]
    reqs=d["roleReqs"].get(r["id"],[])
    tot=0; okn=0
    for sid,mn in reqs:
        for p in members:
            tot+=1; okn+= 1 if lvl(p,sid)>=mn else 0
    print(r["name"], "members", len(members), "达标率", f"{okn}/{tot}", round(okn/tot*100,1) if tot else 0)
# evidence count avg
ev=sum(len(e.get("ev") or []) for p in d["people"] for e in p["skills"].values())
print("total ev", ev, "avg per person", round(ev/14,1))
print("verified rate", round(179/243*100,1))
print("people with aspir", sum(1 for p in d["people"] if p.get("aspirations")), "total targets", sum(len(p.get("aspirations") or {}) for p in d["people"]))
