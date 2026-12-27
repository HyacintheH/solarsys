#!/usr/bin/env python3
"""Cartes des galaxies (trou de ver) : art/raw/gx-*.jpeg -> img/gen/gx/*.webp.
Les surfaces de planètes sont raccordées entre leurs bords gauche et droit."""
import glob, os
import numpy as np
from PIL import Image

os.makedirs("img/gen/gx", exist_ok=True)
for path in sorted(glob.glob("art/raw/gx-*.jpeg")):
    name = os.path.basename(path)[3:-5]
    image = Image.open(path).convert("RGB")
    if name in ("galaxie", "vortex"):
        image = image.resize((1024, 1024), Image.LANCZOS)
        pixels = np.asarray(image, np.float32)
        # Bords ramenés au noir pur : en mélange additif, aucun carré ne doit se voir
        y, x = np.mgrid[-1:1:1024j, -1:1:1024j]
        pixels *= np.clip((1.0 - np.hypot(x, y)) / 0.12, 0, 1)[..., None]
    else:
        pixels = np.asarray(image.resize((1024, 512), Image.LANCZOS), np.float32)
        # L'écart entre les deux bords est réparti sur une bande, sans doubler les détails
        band = 80
        gap = (pixels[:, -1] - pixels[:, 0]) / 2
        fade = np.linspace(1, 0, band)[None, :, None] ** 2
        pixels[:, :band] += gap[:, None] * fade
        pixels[:, -band:] -= gap[:, None] * fade[:, ::-1]
    Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8)).save(f"img/gen/gx/{name}.webp", quality=82, method=6)
    print(name, os.path.getsize(f"img/gen/gx/{name}.webp") // 1024, "Ko")
