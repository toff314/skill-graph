import json, urllib.request, time
BASE="http://localhost:19090"
def call(path, method="GET", body=None, tok=None, timeout=150):
    h={"Content-Type":"application/json"}
    if tok: h["Authorization"]="Bearer "+tok
    req=urllib.request.Request(BASE+path, data=(json.dumps(body).encode() if body is not None else None), headers=h, method=method)
    return json.load(urllib.request.urlopen(req, timeout=timeout))
tok=call("/api/auth/login","POST",{"username":"admin","password":"admin123"})["data"]["token"]
t0=time.time()
try:
    r=call("/api/jd/analyze","POST",{},tok,timeout=170)
    d=r.get("data",{})
    print("elapsed", round(time.time()-t0,1), "mode", d.get("mode"), "jobs", d.get("jobs"), "skills", len(d.get("skills",[])), "roles", len(d.get("roles",[])))
    print("top skills:", d.get("skills",[])[:8])
    print("roles:", [(x.get("name"), x.get("jobs"), len(x.get("reqs",[]))) for x in d.get("roles",[])])
except Exception as e:
    print("ERR", e, round(time.time()-t0,1))
