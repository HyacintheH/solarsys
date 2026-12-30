#!/usr/bin/env python3
"""TON 618 (Pillow) : la vue d'artiste du trou noir passée au bleu des quasars, avec ses jets."""
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
src = Image.open(ROOT / "img/gen/blackhole.webp").convert("RGBA")
r, g, b, a = src.split()
blue = Image.merge("RGB", (b.point(lambda v: min(255, int(v * 1.15))), g, r))

rnd = random.Random(618)
jets = Image.new("L", src.size, 0)
d = ImageDraw.Draw(jets)
for sens in (-1, 1):
    for _ in range(90):
        x = rnd.gauss(0, 7)
        y0, long = rnd.uniform(150, 230), rnd.uniform(90, 260)
        d.line((512 + x * .4, 512 + sens * y0, 512 + x * 2.2, 512 + sens * (y0 + long)), fill=rnd.randint(18, 60), width=rnd.randint(2, 7))
fade = Image.linear_gradient("L").resize((1024, 512))
mask = Image.new("L", src.size, 0)
mask.paste(fade, (0, 0))                      # s'éteint vers le haut
mask.paste(fade.transpose(Image.FLIP_TOP_BOTTOM), (0, 512))
jets = ImageChops.multiply(jets.filter(ImageFilter.GaussianBlur(7)), mask.point(lambda v: min(255, v * 2)))
tint = Image.merge("RGB", (jets.point(lambda v: int(v * .7)), jets.point(lambda v: int(v * .9)), jets))
out = ImageChops.screen(blue, tint).convert("RGBA")
out.putalpha(ImageChops.lighter(a, jets.point(lambda v: min(255, int(v * 1.4)))))
out.save(ROOT / "img/gen/blackhole-ton618.webp", "WEBP", quality=88, method=6)
print("img/gen/blackhole-ton618.webp")
