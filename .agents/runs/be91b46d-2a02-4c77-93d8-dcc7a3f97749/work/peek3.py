import json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
print("SKILLS:")
for s in d["skills"]:
    print(f"{s['id']:5} {s['name']:22} {s.get('cat',''):10} verified={s.get('verified')} levels={len(s.get('levels') or [])} def={str(s.get('def'))[:40]}")
print()
for p in d["people"]:
    print("="*20, p["id"], p["name"], p.get("title"), p.get("role"), p.get("gradeP"), p.get("gradeT"), "unit=", p.get("unit"), "orgId=", p.get("orgId"))
    sk = p.get("skills", {})
    for sid, e in list(sk.items())[:6]:
        print("   ", sid, json.dumps(e, ensure_ascii=False)[:500])
    print("   keys of entry:", list(next(iter(sk.values())).keys()) if sk else None)
    print("   scoreHistory n=", len(p.get("scoreHistory") or []), "sample:", json.dumps((p.get("scoreHistory") or [])[-2:], ensure_ascii=False)[:400])
    print("   projects:", p.get("projects"))
    print("   collect:", json.dumps(p.get("collect"), ensure_ascii=False)[:200])
    print("   gitlab:", json.dumps(p.get("gitlab"), ensure_ascii=False)[:200])
    print("   jixiao:", json.dumps(p.get("jixiao"), ensure_ascii=False)[:200])
    print("   resume:", (p.get("resume") or "")[:120] if isinstance(p.get("resume"), str) else json.dumps(p.get("resume"), ensure_ascii=False)[:200])
