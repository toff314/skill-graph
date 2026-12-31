import sys
from pypdf import PdfReader
src = sys.argv[1]; out = sys.argv[2]
r = PdfReader(src)
parts = []
for i, p in enumerate(r.pages):
    t = p.extract_text() or ""
    t = t.encode("utf-8", "ignore").decode("utf-8", "ignore")
    parts.append(f"\n===== PAGE {i+1} =====\n" + t)
txt = "\n".join(parts)
open(out, "w", encoding="utf-8").write(txt)
print("pages", len(r.pages), "chars", len(txt))
