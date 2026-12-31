import json, urllib.request
BASE = "http://localhost:19090"
def login(u, p):
    req = urllib.request.Request(BASE + "/api/auth/login", data=json.dumps({"username":u,"password":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["data"]["token"]
def get(path, tok):
    req = urllib.request.Request(BASE + path, headers={"Authorization": "Bearer " + tok})
    return json.load(urllib.request.urlopen(req))["data"]
tok = login("admin", "admin123")
d = get("/api/bootstrap", tok)
print("people:", len(d["people"]), "skills:", len(d["skills"]), "projects:", len(d["projects"]))
print("perf stages:", [(s["name"], s["status"]) for s in d["perf"]["stages"]])
print("perf feedback:", len(d["perf"].get("feedback", [])))
# counts
ver = pend = selfc = 0
covered=set()
for p in d["people"]:
    for sid, s in p["skills"].items():
        if s.get("level",0)>0: covered.add(sid)
        if s["status"]=="verified": ver+=1
        elif s["status"]=="pending": pend+=1
        else: selfc+=1
print("verified", ver, "pending", pend, "self", selfc, "coverage", round(len(covered)/len(d["skills"])*100))
print("aspirations p1:", d["people"][0].get("aspirations"))
lb = get("/api/leaderboard", tok)
print("leaderboard top3:", [(x["name"], x["xp"], x["level"], x["title"]) for x in lb[:4]])
st = get("/api/team/strategy", tok)
print("strategy teams:", [(t["team"], t["members"], t["strength"]) for t in st["teams"]][:12])
print("risks:", len(st["risks"]), st["risks"][:4])
print("gaps:", len(st["gaps"]), st["gaps"][:4])
pr = get("/api/strategy/plans", tok)
print("plans:", [(p["title"], p["progress"], p["doneCount"], p["totalCount"]) for p in pr])
