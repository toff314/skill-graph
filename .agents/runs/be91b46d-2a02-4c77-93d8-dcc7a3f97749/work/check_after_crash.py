import json
d=json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
print("jds:", len(d["jds"]), "with skills:", sum(1 for j in d["jds"] if j.get("skills")))
print("sample:", d["jds"][0].get("title"), d["jds"][0].get("skills"))
print("audits:", len(d["audits"]), d["audits"][0].get("action") if d["audits"] else None)
print("jdAnalysis?" , "jdAnalysis" in d)
