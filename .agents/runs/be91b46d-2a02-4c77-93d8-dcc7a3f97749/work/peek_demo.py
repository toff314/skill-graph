import json
base = r"D:\work\skill-graph\server\data\tenants\demo"
perf = json.load(open(base + r"\perf.json", encoding="utf-8"))
print("perf keys:", list(perf.keys()))
print(json.dumps(perf, ensure_ascii=False)[:3000])
print()
projects = json.load(open(base + r"\projects.json", encoding="utf-8"))
print("projects:", json.dumps(projects, ensure_ascii=False)[:1200])
print()
ppl = json.load(open(base + r"\people.json", encoding="utf-8"))
print("demo people:", [(p["id"], p.get("name"), p.get("role"), len(p.get("skills",{}))) for p in ppl])
print("people0 keys:", list(ppl[0].keys()))
print(json.dumps(ppl[0], ensure_ascii=False)[:1200])
