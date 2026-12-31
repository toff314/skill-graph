import json, urllib.request
BASE="http://localhost:19090"
def call(path, method="GET", body=None, tok=None):
    h={"Content-Type":"application/json"}
    if tok: h["Authorization"]="Bearer "+tok
    req=urllib.request.Request(BASE+path, data=(json.dumps(body).encode() if body is not None else None), headers=h, method=method)
    return json.load(urllib.request.urlopen(req))
tok=call("/api/auth/login","POST",{"username":"admin","password":"admin123"})["data"]["token"]
st=call("/api/team/strategy",None,None,tok)["data"]
print("teams:", [(t["team"], t["members"], t["strength"]) for t in st["teams"]])
print("gaps:", len(st["gaps"]), [(g["team"], g["skill"], g["need"], g["best"]) for g in st["gaps"][:10]])
print("risks:", len(st["risks"]))
