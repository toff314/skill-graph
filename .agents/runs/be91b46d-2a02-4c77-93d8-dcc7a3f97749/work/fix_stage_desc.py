import json
p = r"D:\work\skill-graph\server\data\db.json"
d = json.load(open(p, encoding="utf-8"))
for s in d["perf"]["stages"]:
    if s["k"] == "process":
        print("before:", s["desc"])
        s["desc"] = "9 次过程记录 · 10 条自动证据 · 2 次中期沟通"
        print("after :", s["desc"])
json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False)
print("saved")
