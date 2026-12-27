#!/usr/bin/env python3
"""Versions demi-taille des grandes images de img/gen/, pour les téléphones (img/gen/sm/)."""
import pathlib
from PIL import Image
root = pathlib.Path("img/gen")
made, before, after = [], 0, 0
for f in sorted(root.rglob("*.webp")):
    if root / "sm" in f.parents:
        continue
    im = Image.open(f)
    if im.width <= 1024:
        continue
    out = root / "sm" / f.relative_to(root)
    out.parent.mkdir(parents=True, exist_ok=True)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(out, "WEBP", quality=86, method=6, exact=True)
    made.append(f.relative_to(root).with_suffix("").as_posix())
    before += f.stat().st_size
    after += out.stat().st_size
print(len(made), "images", before // 1000, "k ->", after // 1000, "k")
print(made)
