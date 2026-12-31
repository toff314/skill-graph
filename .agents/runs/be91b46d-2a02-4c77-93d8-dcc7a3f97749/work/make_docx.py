# -*- coding: utf-8 -*-
"""把 04-论文-数字人力资源管理优化方案.md 转成 Word（封面 + 目录域 + 正文 + 页码）。"""
import re, os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BASE = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
SRC = os.path.join(BASE, "04-论文-数字人力资源管理优化方案.md")
OUT = os.path.join(BASE, "04-论文-数字人力资源管理优化方案.docx")

md = open(SRC, encoding="utf-8").read()

# ---------- split front / body ----------
i = md.find("## 摘要")
front, body = md[:i], md[i:]
# remove the markdown 目录 block from body
j = body.find("## 目录")
if j >= 0:
    k = body.find("## 1 引言")
    body = body[:j] + body[k:]

lines = front.splitlines()
title = ""
subtitle = ""
meta_lines = []
for ln in lines:
    s = ln.strip()
    if s.startswith("# ") and not title:
        title = s[2:].strip()
    elif s.startswith("## "):
        subtitle = s[3:].strip()
    elif s and s != "---" and not s.startswith("## "):
        meta_lines.append(s)

doc = Document()

# ---------- base styles ----------
st = doc.styles["Normal"]
st.font.name = "宋体"
st.font.size = Pt(12)
st.element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")
st.paragraph_format.line_spacing = 1.5
st.paragraph_format.space_after = Pt(4)

for name, size in (("Heading 1", 16), ("Heading 2", 14), ("Heading 3", 12.5)):
    h = doc.styles[name]
    h.font.name = "黑体"
    h.element.rPr.rFonts.set(qn("w:eastAsia"), "黑体")
    h.font.size = Pt(size)
    h.font.bold = True
    h.font.color.rgb = RGBColor(0x1F, 0x2A, 0x44)

for sec in doc.sections:
    sec.page_height = Cm(29.7)
    sec.page_width = Cm(21.0)
    sec.left_margin = Cm(2.7)
    sec.right_margin = Cm(2.7)
    sec.top_margin = Cm(2.5)
    sec.bottom_margin = Cm(2.3)


def set_east_asia(run, name="宋体"):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)


def add_page_field(par):
    run = par.add_run()
    f1 = OxmlElement("w:fldChar"); f1.set(qn("w:fldCharType"), "begin")
    it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = "PAGE"
    f2 = OxmlElement("w:fldChar"); f2.set(qn("w:fldCharType"), "end")
    run._r.append(f1); run._r.append(it); run._r.append(f2)
    return run


def set_pgnum(section, start=1, fmt="decimal"):
    sectPr = section._sectPr
    for el in sectPr.findall(qn("w:pgNumType")):
        sectPr.remove(el)
    el = OxmlElement("w:pgNumType")
    el.set(qn("w:start"), str(start))
    el.set(qn("w:fmt"), fmt)
    sectPr.append(el)


# ---------- 封面 ----------
for _ in range(4):
    doc.add_paragraph()
for _ in range(3):
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
if len(title) > 16 and "数字" in title:
    k = title.index("数字")
    t1, t2 = title[:k], title[k:]
else:
    t1, t2 = title, ""
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run(t1); r.bold = True; r.font.size = Pt(26); set_east_asia(r, "黑体")
if t2:
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(t2); r.bold = True; r.font.size = Pt(26); set_east_asia(r, "黑体")
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run(subtitle); r.font.size = Pt(15); set_east_asia(r, "楷体")
for _ in range(6):
    doc.add_paragraph()
for ln in meta_lines:
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    clean = ln.replace("　", "    ").replace("**", "")
    r = p.add_run(clean); r.font.size = Pt(13); set_east_asia(r, "宋体")
for _ in range(3):
    doc.add_paragraph()

# ---------- 目录节 ----------
sec_toc = doc.add_section(WD_SECTION.NEW_PAGE)
set_pgnum(sec_toc, 1, "lowerRoman")
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("目  录"); r.bold = True; r.font.size = Pt(18); set_east_asia(r, "黑体")
# TOC field
p = doc.add_paragraph()
run = p.add_run()
f1 = OxmlElement("w:fldChar"); f1.set(qn("w:fldCharType"), "begin"); f1.set(qn("w:dirty"), "true")
it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = 'TOC \\o "1-2" \\h \\z \\u'
fsep = OxmlElement("w:fldChar"); fsep.set(qn("w:fldCharType"), "separate")
t = OxmlElement("w:t"); t.text = "右键此处选择“更新域”可生成页码目录"
f2 = OxmlElement("w:fldChar"); f2.set(qn("w:fldCharType"), "end")
run._r.append(f1); run._r.append(it); run._r.append(fsep); run._r.append(t); run._r.append(f2)

# 让 Word 打开时自动更新域
settings = doc.settings.element
uf = OxmlElement("w:updateFields"); uf.set(qn("w:val"), "true")
settings.append(uf)

# ---------- 正文节 ----------
sec_body = doc.add_section(WD_SECTION.NEW_PAGE)
set_pgnum(sec_body, 1, "decimal")

# ---------- footer page numbers ----------
for idx, sec in enumerate(doc.sections):
    sec.footer.is_linked_to_previous = False
    fp = sec.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if idx == 0:
        continue  # 封面无页码
    run = fp.add_run()
    f1 = OxmlElement("w:fldChar"); f1.set(qn("w:fldCharType"), "begin")
    it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = "PAGE"
    f2 = OxmlElement("w:fldChar"); f2.set(qn("w:fldCharType"), "end")
    run._r.append(f1); run._r.append(it); run._r.append(f2)
    run.font.size = Pt(9)


# ---------- helpers ----------
def add_runs(par, text, base_size=12, bold=False):
    """处理 **bold** 与 `code`"""
    text = text.replace("**", " $\x01$ ")  # placeholder trick not needed; simpler below
    # simpler robust parse:
    par.clear() if hasattr(par, "clear") else None


def rich_paragraph(text, style=None, align=None, size=12, indent=True, bold_all=False):
    text = text.replace("\\*", "*")
    p = doc.add_paragraph(style=style)
    if align is not None:
        p.alignment = align
    if indent:
        p.paragraph_format.first_line_indent = Pt(24)
    # parse **bold** and `code`
    tokens = re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)
    for tk in tokens:
        if not tk:
            continue
        if tk.startswith("**") and tk.endswith("**"):
            r = p.add_run(tk[2:-2]); r.bold = True
        elif tk.startswith("`") and tk.endswith("`"):
            r = p.add_run(tk[1:-1]); r.font.name = "Consolas"; r.font.size = Pt(size - 1.5)
            continue
        else:
            r = p.add_run(tk)
            if bold_all:
                r.bold = True
        r.font.size = Pt(size)
        set_east_asia(r)
    return p


def add_table(rows):
    # rows: list of list of cell strings (first is header)
    ncol = max(len(r) for r in rows)
    t = doc.add_table(rows=len(rows), cols=ncol)
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for ri, row in enumerate(rows):
        for ci in range(ncol):
            cell = t.cell(ri, ci)
            txt = row[ci] if ci < len(row) else ""
            cell.text = ""
            p = cell.paragraphs[0]
            p.paragraph_format.line_spacing = 1.15
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(txt.replace("**", "").replace("\\*", "*"))
            r.font.size = Pt(9.5)
            set_east_asia(r)
            if ri == 0:
                r.bold = True
                # 表头底色
                tcPr = cell._tc.get_or_add_tcPr()
                shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), "DCE6F1")
                tcPr.append(shd)
    return t


# ---------- parse body ----------
blines = body.splitlines()
i = 0
in_code = False
code_buf = []
while i < len(blines):
    line = blines[i]
    s = line.strip()

    if s.startswith("```"):
        if not in_code:
            in_code = True; code_buf = []
        else:
            in_code = False
            # render code block
            for cl in code_buf:
                p = doc.add_paragraph()
                p.paragraph_format.line_spacing = 1.0
                p.paragraph_format.space_after = Pt(0)
                r = p.add_run(cl if cl else " ")
                r.font.name = "Consolas"; r.font.size = Pt(9.5)
            doc.add_paragraph()
        i += 1
        continue
    if in_code:
        code_buf.append(line)
        i += 1
        continue

    if not s or s == "---":
        i += 1
        continue

    # heading
    if s.startswith("### "):
        h = doc.add_heading(level=2)
        r = h.add_run(s[4:].replace("**", "").replace("\\*", "*"))
        r.font.size = Pt(14); set_east_asia(r, "黑体")
        i += 1; continue
    if s.startswith("## "):
        h = doc.add_heading(level=1)
        r = h.add_run(s[3:].replace("**", "").replace("\\*", "*"))
        r.font.size = Pt(16); set_east_asia(r, "黑体")
        i += 1; continue
    if s.startswith("# "):
        h = doc.add_heading(level=1)
        r = h.add_run(s[2:]); r.font.size = Pt(16); set_east_asia(r, "黑体")
        i += 1; continue

    # image
    m = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", s)
    if m:
        alt, rel = m.group(1), m.group(2)
        fp = os.path.join(BASE, rel)
        if os.path.exists(fp):
            p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(2)
            width = Cm(15.0)
            if "profile" in rel or "staffing" in rel or "dictionary" in rel or "audit" in rel or "org" in rel:
                width = Cm(14.0)
            p.add_run().add_picture(fp, width=width)
            p.paragraph_format.keep_with_next = True
            cap = doc.add_paragraph(); cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = cap.add_run(alt); r.font.size = Pt(10); r.bold = True; set_east_asia(r)
        i += 1; continue

    # table caption (**表 N ...**)
    if s.startswith("**表") and s.endswith("**"):
        p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(6)
        r = p.add_run(s.strip("*")); r.font.size = Pt(10.5); r.bold = True; set_east_asia(r)
        i += 1; continue

    # markdown table
    if s.startswith("|") and s.endswith("|"):
        rows = []
        while i < len(blines) and blines[i].strip().startswith("|"):
            row = blines[i].strip().strip("|")
            cells = [c.strip() for c in row.split("|")]
            if not all(re.fullmatch(r":?-{2,}:?", c.replace(" ", "")) for c in cells if c):
                rows.append(cells)
            i += 1
        if rows:
            add_table(rows)
            doc.add_paragraph()
        continue

    # list items
    if s.startswith("- "):
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.line_spacing = 1.4
        # rich inline
        text = s[2:].replace("\\*", "*")
        tokens = re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)
        for tk in tokens:
            if not tk: continue
            if tk.startswith("**") and tk.endswith("**"):
                r = p.add_run(tk[2:-2]); r.bold = True
            elif tk.startswith("`") and tk.endswith("`"):
                r = p.add_run(tk[1:-1]); r.font.name = "Consolas"; r.font.size = Pt(10.5)
                continue
            else:
                r = p.add_run(tk)
            r.font.size = Pt(12); set_east_asia(r)
        i += 1; continue

    m = re.match(r"^(\d+)\.\s+(.*)$", s)
    if m:
        p = doc.add_paragraph(style="List Number")
        p.paragraph_format.line_spacing = 1.4
        text = m.group(2).replace("\\*", "*")
        tokens = re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)
        for tk in tokens:
            if not tk: continue
            if tk.startswith("**") and tk.endswith("**"):
                r = p.add_run(tk[2:-2]); r.bold = True
            elif tk.startswith("`") and tk.endswith("`"):
                r = p.add_run(tk[1:-1]); r.font.name = "Consolas"; r.font.size = Pt(10.5)
                continue
            else:
                r = p.add_run(tk)
            r.font.size = Pt(12); set_east_asia(r)
        i += 1; continue

    # normal paragraph
    rich_paragraph(s)
    i += 1

doc.save(OUT)
print("saved", OUT, os.path.getsize(OUT))
