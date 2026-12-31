from PIL import Image
import numpy as np

raw = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\21-system-org-raw.png"
dst = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots\21-system-org.png"
im = Image.open(raw).convert("RGB")
W, H = im.size
y0 = 285
bands = [(420, 870), (1000, 1345), (1480, 1760), (1780, 2060)]
BLOCK = 24
for x0, x1 in bands:
    region = im.crop((x0, y0, x1, H))
    w, h = region.size
    small = region.resize((max(1, w // BLOCK), max(1, h // BLOCK)))
    big = small.resize((w, h), Image.NEAREST)
    im.paste(big, (x0, y0))
im = im.crop((0, 0, W, 2560))
im.save(dst)

# 再检查是否还有漏网暗像素
g = np.array(im.convert("L"))
for lo, hi, name in [(400, 420, "left"), (870, 1000, "gap1"), (1345, 1480, "gap2"),
                     (1760, 1780, "gap3"), (2060, 2140, "after-col4"), (0, 400, "sidebar")]:
    seg = g[y0:, lo:hi]
    n = int((seg < 120).sum())
    print(name, "dark<120:", n, "min:", int(seg.min()))
print("saved", im.size)
