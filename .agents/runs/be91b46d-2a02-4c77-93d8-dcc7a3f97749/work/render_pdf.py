import fitz, os
pdf = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-预览.pdf"
out = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\pdfpages"
os.makedirs(out, exist_ok=True)
doc = fitz.open(pdf)
for i in [0, 1, 5, 12, 20, 30, 40, 45]:
    pg = doc[i]
    pix = pg.get_pixmap(dpi=80)
    pix.save(os.path.join(out, f"page-{i+1}.png"))
print("rendered", doc.page_count)
