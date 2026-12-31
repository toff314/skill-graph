import hashlib, json
d = json.load(open(r"D:\work\skill-graph\server\data\db.json", encoding="utf-8"))
u = [x for x in d["users"] if x["username"]=="admin"][0]
h = hashlib.scrypt(b"admin123", salt=u["salt"].encode(), n=16384, r=8, p=1, dklen=32).hex()
print("match:", h == u["hash"])
print("salt", u["salt"], "len", len(u["salt"]))
