import zipfile, os, sys
out = sys.argv[1]

# --- minimal valid PDF (with xref) ---
objs = []
objs.append("<< /Type /Catalog /Pages 2 0 R >>")
objs.append("<< /Type /Pages /Kids [3 0 R] /Count 1 >>")
objs.append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>")
stream = "BT /F1 12 Tf 20 100 Td (Go Kubernetes backend cloud security) Tj ET"
objs.append("<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
objs.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
buf = "%PDF-1.4\n"
offsets = []
for i, o in enumerate(objs, 1):
    offsets.append(len(buf.encode("latin-1")))
    buf += "%d 0 obj\n%s\nendobj\n" % (i, o)
xref_pos = len(buf.encode("latin-1"))
buf += "xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
for off in offsets:
    buf += "%010d 00000 n \n" % off
buf += "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref_pos)
with open(os.path.join(out, "sample.pdf"), "wb") as f:
    f.write(buf.encode("latin-1"))

# --- minimal docx (zip with word/document.xml) ---
doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Go Kubernetes cloud security</w:t></w:r></w:p></w:body></w:document>'
with zipfile.ZipFile(os.path.join(out, "sample.docx"), "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
    z.writestr("word/document.xml", doc)
print("ok")
