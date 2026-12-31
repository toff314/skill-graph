from docx import Document
p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\04-论文-数字人力资源管理优化方案.docx"
d = Document(p)
print("paragraphs:", len(d.paragraphs), "tables:", len(d.tables), "sections:", len(d.sections))
imgs = [r for r in d.part.rels.values() if "image" in r.reltype]
print("images:", len(imgs))
h1 = [x.text for x in d.paragraphs if x.style.name == "Heading 1"]
h2 = [x.text for x in d.paragraphs if x.style.name == "Heading 2"]
print("H1:", h1)
print("H2 count:", len(h2), h2[:12])
txt = "\n".join(x.text for x in d.paragraphs) + "\n" + "\n".join(c.text for t in d.tables for row in t.rows for c in row.cells)
print("chars total:", len(txt))
