#!/usr/bin/env python3
"""Images du carnet de vol et des destinations ajoutées : art/raw/ -> img/gen/ (Pillow + numpy)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "art/raw", ROOT / "img/gen"

def raw(name):
    return Image.open(RAW / f"{name}.jpg").convert("RGB")

def save(im, name, q=84):
    path = OUT / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=q, method=6)
    print(f"{path.relative_to(ROOT)}  {im.size}  {path.stat().st_size // 1024} Ko")

save(raw("logbook").crop((270, 132, 2226, 1544)).resize((1400, 1010), Image.LANCZOS), "carnet/logbook")

# Planche de 16 tampons (4 x 4), dans l'ordre du carnet
IDS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune",
       "voyager-1", "orion-nebula", "pillars-of-creation", "andromeda",
       "m87-black-hole", "crab-nebula", "trappist-1", "halley"]
sheet = raw("stamps")
# Gemini a dessiné une « tache rouge » sur Vénus : on la recouvre avec les nuages voisins
patch = sheet.crop((720, 318, 832, 392))
mask = Image.new("L", patch.size, 0)
ImageDraw.Draw(mask).ellipse((10, 8, 102, 66), fill=255)
sheet.paste(patch, (792, 312), mask.filter(ImageFilter.GaussianBlur(6)))
for i, name in enumerate(IDS):
    cx, cy = [290, 780, 1269, 1756][i % 4], [289, 779, 1269, 1759][i // 4]
    save(sheet.crop((cx - 244, cy - 244, cx + 244, cy + 244)).resize((256, 256), Image.LANCZOS), f"carnet/{name}")

# Trou noir : le noir devient transparent, sauf l'ombre à l'intérieur de l'anneau
hole = raw("blackhole")
a = np.asarray(hole, np.float32)
alpha = np.clip(a.max(axis=2) * 1.5 - 8, 0, 255)
y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
alpha = np.maximum(alpha, np.clip(304 - np.hypot(x - 1024, y - 1033), 0, 1) * 255)
rgba = Image.fromarray(np.dstack([a, alpha]).astype(np.uint8), "RGBA")
save(rgba.resize((1024, 1024), Image.LANCZOS), "blackhole", 88)

save(raw("crab").resize((1024, 1024), Image.LANCZOS), "crab")
save(raw("comet").resize((1024, 512), Image.LANCZOS), "comet")

# Atlas TRAPPIST-1 : 4 x 2 cases, la dernière vide
atlas = raw("trappist")
w, h = atlas.width // 4, atlas.height // 2
for i in range(7):
    cell = atlas.crop((i % 4 * w + 2, i // 4 * h + 2, (i % 4 + 1) * w - 2, (i // 4 + 1) * h - 2))
    save(cell.resize((512, 256), Image.LANCZOS), f"trappist/{i + 1}")
