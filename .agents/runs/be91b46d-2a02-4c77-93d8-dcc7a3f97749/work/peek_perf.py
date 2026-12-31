import json
p = json.load(open(r"D:\work\skill-graph\server\data\tenants\demo\perf.json", encoding="utf-8"))["perf"]
for k in ["checkins","workEvidence","skillSuggestions","gaps","nextGoals","retroNote","totalHours","hoursRange"]:
    print("==", k, ":", json.dumps(p.get(k), ensure_ascii=False)[:1500])
print(list(p.keys()))
