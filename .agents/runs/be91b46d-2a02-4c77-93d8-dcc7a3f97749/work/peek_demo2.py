import json
base = r"D:\work\skill-graph\server\data\tenants\demo"
for f in ["dictionary.json","people.json","perf.json","projects.json","roles.json","tenant.json","users.json","plugins.json","grade-standards.json"]:
    d = json.load(open(base + "\\" + f, encoding="utf-8"))
    print("="*10, f, type(d).__name__, list(d.keys())[:12] if isinstance(d, dict) else len(d))
    if f == "people.json":
        ppl = d if isinstance(d, list) else (d.get("people") or [])
        print(" n=", len(ppl))
        if ppl:
            print(" keys:", list(ppl[0].keys()))
            print(json.dumps(ppl[0], ensure_ascii=False)[:2000])
    if f == "dictionary.json":
        print(json.dumps(d, ensure_ascii=False)[:1500])
    if f == "roles.json":
        print(json.dumps(d, ensure_ascii=False)[:800])
    if f == "tenant.json":
        print(json.dumps(d, ensure_ascii=False)[:600])
