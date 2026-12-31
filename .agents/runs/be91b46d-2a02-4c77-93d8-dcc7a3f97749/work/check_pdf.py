from pypdf import PdfReader
r = PdfReader(r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-预览.pdf")
print("pages:", len(r.pages))
for i in [0,1,2,3]:
    t = (r.pages[i].extract_text() or "")[:500].replace("\n"," | ")
    print("--- page", i+1, ":", t[:400])
