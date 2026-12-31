import json, urllib.request
BASE = "http://localhost:19090"
def call(path, method="GET", body=None, tok=None):
    h = {"Content-Type":"application/json"}
    if tok: h["Authorization"] = "Bearer " + tok
    req = urllib.request.Request(BASE+path, data=(json.dumps(body).encode() if body is not None else None), headers=h, method=method)
    return json.load(urllib.request.urlopen(req))
tok = call("/api/auth/login", "POST", {"username":"admin","password":"admin123"})["data"]["token"]
for pid in ["P-CLOUD1", "P-CIEM"]:
    b = call(f"/api/projects/{pid}/boss", None, None, tok)["data"]
    print(pid, "boss:", b["maxHp"], b["teamPower"], b["ratio"], "gaps", len(b["gaps"]))
    out = call(f"/api/projects/{pid}/boss/finish", "POST", {}, tok)["data"]
    print("  rewards:", [(r["name"], r["exp"], r["share"]) for r in out.get("rewards", [])])
d = call("/api/bootstrap", None, None, tok)["data"]
print("xpEvents:", len(d.get("xpEvents", [])))
print("projects:", [(p["name"], p["status"]) for p in d["projects"]])
lb = call("/api/leaderboard", None, None, tok)["data"]
print("lb top5:", [(x["name"], x["xp"], x["level"], x["title"]) for x in lb[:5]])
st = call("/api/team/strategy", None, None, tok)["data"]
print("teams:", [(t["team"], t["members"], t["strength"], t["leader"]) for t in st["teams"]][:15])
