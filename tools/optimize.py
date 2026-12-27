#!/usr/bin/env python3
"""Allège les images servies au démarrage. À lancer après tools/textures.py (idempotent)."""
import os
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def save(src, dst, width, quality):
    im = Image.open(src)
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, quality=quality, method=6)


def shrink(path, width, quality):
    """Réduit un fichier sur place, seulement s'il est plus large que demandé."""
    if Image.open(path).width <= width:
        return
    im = Image.open(path)
    im.load()
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, quality=quality, method=6, optimize=True)


# Versions légères des planètes (la version 4K n'est chargée qu'à l'approche)
for n in ["earth", "earth-night", "mars", "jupiter", "saturn", "moon", "mercury", "venus", "uranus", "neptune"]:
    save(f"img/gen/planets/{n}.webp", f"img/gen/planets/low/{n}.webp", 1024, 78)

# Lunes sans carte HD et Pluton
for n in "Io europa ganymede callisto phobos deimos mimas enceladus tethys dione rhea titan iapetus miranda ariel umbriel titania oberon triton charon pluto".split():
    src = f"img/planisphere/{n}map.jpg"
    if os.path.exists(src):
        save(src, f"img/gen/sat/{n}map.webp", 1024, 72)

shrink("img/btn/btn-legend.png", 128, 90)
shrink("img/gen/planets/earth-clouds.webp", 2048, 66)
shrink("img/gen/orbit-view.webp", 1536, 68)
shrink("img/gen/terrain.webp", 1536, 72)
for n in ["grass", "stone", "stone-bump", "asteroid-bump"]:
    shrink(f"img/gen/{n}.webp", 512, 76)
