p = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\make_docx.py"
s = open(p, encoding="utf-8").read()
s = s.replace('''p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run(title); r.bold = True; r.font.size = Pt(26); set_east_asia(r, "黑体")''',
'''if len(title) > 16 and "数字" in title:
    k = title.index("数字")
    t1, t2 = title[:k], title[k:]
else:
    t1, t2 = title, ""
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run(t1); r.bold = True; r.font.size = Pt(26); set_east_asia(r, "黑体")
if t2:
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(t2); r.bold = True; r.font.size = Pt(26); set_east_asia(r, "黑体")''')
s = s.replace('def rich_paragraph(text, style=None, align=None, size=12, indent=True, bold_all=False):\n    p = doc.add_paragraph(style=style)',
              'def rich_paragraph(text, style=None, align=None, size=12, indent=True, bold_all=False):\n    text = text.replace("\\\\*", "*")\n    p = doc.add_paragraph(style=style)')
s = s.replace('r = p.add_run(txt.replace("**", ""))', 'r = p.add_run(txt.replace("**", "").replace("\\\\*", "*"))')
s = s.replace('r = h.add_run(s[4:].replace("**", ""))', 'r = h.add_run(s[4:].replace("**", "").replace("\\\\*", "*"))')
s = s.replace('r = h.add_run(s[3:].replace("**", ""))', 'r = h.add_run(s[3:].replace("**", "").replace("\\\\*", "*"))')
s = s.replace('            p.add_run().add_picture(fp, width=width)', '            p.add_run().add_picture(fp, width=width)\n            p.paragraph_format.keep_with_next = True')
s = s.replace('        text = s[2:]\n', '        text = s[2:].replace("\\\\*", "*")\n')
s = s.replace('        text = m.group(2)\n', '        text = m.group(2).replace("\\\\*", "*")\n')
open(p, "w", encoding="utf-8").write(s)
print("patched")
