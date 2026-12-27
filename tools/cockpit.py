#!/usr/bin/env python3
"""Détoure le cockpit dessiné par Gemini (vitres en vert pur) et produit les WebP du site.

Usage : python3 tools/cockpit.py art/raw/cockpit.png
Puis passer HAS_ART à true dans js/Cockpit.js.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

img = Image.open(sys.argv[1]).convert("RGB")
rgb = np.asarray(img).astype(np.int32)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
# Excès de vert : 0 sur le métal, proche de 255 sur les vitres
excess = g - np.maximum(r, b)
alpha = np.clip((110 - excess) * 255 // 80, 0, 255).astype(np.uint8)
# Liseré vert des bords : on ramène le vert au niveau des autres canaux
rgb[..., 1] = np.where(excess > 0, np.maximum(r, b), g)
out = Image.fromarray(np.dstack([rgb.astype(np.uint8), alpha]), "RGBA")

clear = (alpha < 16).mean()
if clear < 0.2:
    raise SystemExit(f"Seulement {clear:.0%} de vitre détectée : le fond vert est-il bien pur (#00FF00) ?")

for folder, width in (("img/gen", 2560), ("img/gen/sm", 1280)):
    w = min(width, out.width)
    path = ROOT / folder / "cockpit.webp"
    out.resize((w, round(out.height * w / out.width)), Image.LANCZOS).save(path, "WEBP", quality=86)
    print(path.relative_to(ROOT), f"{path.stat().st_size // 1024} Ko, vitre {clear:.0%}")
