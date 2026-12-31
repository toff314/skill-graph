import json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
orgs = {o["id"]: o for o in d["orgs"]}
target = "ORG174"
bypar = {}
for o in d["orgs"]:
    bypar.setdefault(o.get("parentId"), []).append(o)
def show(oid, depth=0):
    o = orgs.get(oid)
    if not o: return
    print("  "*depth + f"{o['id']} {o['name']} leader={o.get('leaderId')}")
    for c in bypar.get(oid, []):
        show(c["id"], depth+1)
# print path root
cur = orgs[target]; path=[]
while cur: path.append(cur); cur = orgs.get(cur.get("parentId"))
print("PATH:", " / ".join(f"{p['id']}:{p['name']}" for p in reversed(path)))
root = path[-1]
show(root["id"], 0)
print("total orgs:", len(d["orgs"]))
print("sample orgs 170-178:", json.dumps(d["orgs"][-10:], ensure_ascii=False)[:2000])
