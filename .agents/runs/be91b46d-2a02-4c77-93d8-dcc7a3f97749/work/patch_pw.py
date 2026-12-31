import json, hashlib
PATH = r"D:\work\skill-graph\server\data\db.json"
d = json.load(open(PATH, encoding="utf-8"))
u = next(x for x in d["users"] if x["username"] == "yuanwu")
salt = hashlib.sha256(b"yuanwu-salt").hexdigest()[:16]
u["salt"] = salt
u["hash"] = hashlib.scrypt(b"yuanwu123", salt=salt.encode(), n=16384, r=8, p=1, dklen=32).hex()
json.dump(d, open(PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("yuanwu password set to yuanwu123")
for x in d["users"]:
    print(x["username"], x["role"], x.get("personId"))
