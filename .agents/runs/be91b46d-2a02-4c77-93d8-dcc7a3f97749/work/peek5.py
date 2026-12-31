import json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
p = d["people"][0]
print("p1.jixiao keys:", list((p.get("jixiao") or {}).keys()))
print(json.dumps(p.get("jixiao"), ensure_ascii=False)[:3000])
print("interestResult:", json.dumps(d.get("interestResult"), ensure_ascii=False)[:300])
print("perf:", json.dumps(d.get("perf"), ensure_ascii=False)[:600])
