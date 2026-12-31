import os
from PIL import Image
src = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\screenshots"
out = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\thumbs"
os.makedirs(out, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith(".png"): continue
    im = Image.open(os.path.join(src, f))
    w, h = im.size
    scale = 1200 / w
    im2 = im.resize((1200, int(h * scale)))
    # 长图切段：超过 1400 高的切成若干段
    n = max(1, (im2.size[1] + 1399) // 1400)
    for i in range(n):
        seg = im2.crop((0, i * 1400, 1200, min((i + 1) * 1400, im2.size[1])))
        seg.save(os.path.join(out, f[:-4] + ("_%d" % i if n > 1 else "") + ".png"))
    print(f, (w, h), "->", n, "parts")
