import json, urllib.request
BASE="http://localhost:19090"
d=json.load(open(r"D:\work\skill-graph\server\data\db.json",encoding="utf-8"))
tok=[t for t,v in d["sessions"].items() if v.get("userId")=="u1"][0]
def get(p):
    r=urllib.request.Request(BASE+p, headers={"Authorization":"Bearer "+tok})
    return json.load(urllib.request.urlopen(r))
print("health:", get("/api/health")["data"]["status"])
st=get("/api/state") if True else None
print("keys", list(st.keys())[:10])
