import json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
orgs = {o["id"]: o for o in d["orgs"]}
for p in d["people"]:
    o = orgs.get(p.get("orgId"))
    print(p["name"], p.get("orgId"), o and o["name"], "parent:", o and orgs.get(o.get("parentId"),{}).get("name"))
def path(oid):
    out=[]; cur=orgs.get(oid)
    while cur: out.append(cur["name"]); cur = orgs.get(cur.get("parentId"))
    return "/".join(reversed(out))
print("path of ORG174:", path("ORG174"))
print("children of ORG174:", [ (o["id"], o["name"]) for o in d["orgs"] if o.get("parentId")=="ORG174" ])
print("jds titles:", [(j.get("title"), j.get("company"), j.get("city"), j.get("salary")) for j in d["jds"][:15]])
print("jd[0]:", json.dumps(d["jds"][0], ensure_ascii=False)[:800])
print()
print("projects P-NEW1 need:", json.dumps(d["projects"][0].get("need"), ensure_ascii=False)[:1000])
print("users:", [(u["username"], u["role"], u.get("personId")) for u in d["users"]])
