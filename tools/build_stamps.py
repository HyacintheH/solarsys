#!/usr/bin/env python3
"""Tampons du carnet ajoutés après la planche d'origine, dessinés à partir d'images du dépôt (Pillow)."""
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "img/gen/carnet"
S, F = 1024, 4  # dessin en 1024 px, réduit à 256
WHITE = (255, 255, 255)


def ring(d, r, width, ink):
    d.ellipse((512 - r, 512 - r, 512 + r, 512 + r), outline=ink, width=width)


def stamp():
    im = Image.new("RGB", (S, S), WHITE)
    return im, ImageDraw.Draw(im)


def finish(im, ink, name):
    d = ImageDraw.Draw(im)
    ring(d, 432, 30, ink)
    rnd = random.Random(name)  # grain d'encre, identique à chaque construction
    for _ in range(380):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(403, 431)
        x, y = 512 + r * math.cos(a), 512 + r * math.sin(a)
        d.ellipse((x, y, x + rnd.uniform(2, 5), y + rnd.uniform(2, 5)), fill=WHITE)
    im.resize((256, 256), Image.LANCZOS).save(OUT / f"{name}.webp", "WEBP", quality=84, method=6)
    print(f"img/gen/carnet/{name}.webp")


def disc(name, source, ink, zoom=1.0):
    """Photo en une seule encre dans un médaillon plein (comme Orion ou Andromède)."""
    photo = Image.open(ROOT / source).convert("L")
    w = int(photo.width / zoom)
    photo = photo.crop(((photo.width - w) // 2, (photo.height - w) // 2, (photo.width + w) // 2, (photo.height + w) // 2))
    photo = ImageEnhance.Contrast(ImageOps.autocontrast(photo, 0.5)).enhance(1.15).resize((760, 760), Image.LANCZOS)
    tone = ImageOps.colorize(photo, black=ink, white=WHITE, mid=tuple((c + 255) // 2 for c in ink), midpoint=140)
    mask = Image.new("L", (760, 760), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, 759, 759), fill=255)
    im, _ = stamp()
    im.paste(tone, (132, 132), mask)
    finish(im, ink, name)


def pluto():
    ink = (110, 66, 44)
    photo = ImageOps.equalize(Image.open(ROOT / "img/pluton.jpg").convert("L"))
    box = ImageOps.invert(Image.open(ROOT / "img/pluton.jpg").convert("L").point(lambda v: 255 if v < 30 else 0)).getbbox()
    photo = ImageEnhance.Sharpness(photo.crop(box).resize((600, 600), Image.LANCZOS)).enhance(2)
    mask = Image.new("L", (600, 600), 0)
    ImageDraw.Draw(mask).ellipse((5, 5, 594, 594), fill=255)
    im, d = stamp()
    im.paste(ImageOps.colorize(photo, black=ink, white=WHITE), (212, 212), mask)
    ring(d, 298, 8, ink)
    ring(d, 388, 10, ink)
    finish(im, ink, "pluto")


def lagrange():
    """Le télescope Webb, posté au point L2 : miroir en hexagones sur son pare-soleil."""
    ink = (36, 74, 94)
    im, d = stamp()
    ring(d, 388, 10, ink)
    for k, y in enumerate((650, 690, 728)):
        w = 320 - k * 30
        d.polygon([(512 - w, y), (512, y - 54), (512 + w, y), (512, y + 54)], fill=WHITE, outline=ink, width=12)
    r = 66
    for q in range(-2, 3):
        for s in range(-2, 3):
            if abs(q + s) > 2 or (q, s) == (0, 0):
                continue
            x, y = 512 + 1.5 * r * q, 400 + math.sqrt(3) * r * (s + q / 2)
            hexa = [(x + (r - 4) * math.cos(a * math.pi / 3), y + (r - 4) * math.sin(a * math.pi / 3)) for a in range(6)]
            d.polygon(hexa, fill=WHITE, outline=ink, width=11)
    d.line((440, 290, 512, 390, 584, 290), fill=ink, width=9)
    d.ellipse((488, 376, 536, 424), fill=ink)
    finish(im, ink, "lagrange-l2")


def marguerite():
    ink = (122, 44, 40)
    im, d = stamp()
    ring(d, 388, 10, ink)

    def oval(box, fill=WHITE, width=13):
        d.ellipse(box, fill=fill, outline=ink, width=width)

    for side in (-1, 1):  # cornes puis oreilles
        d.line([(512 + side * 100, 330), (512 + side * 165, 265), (512 + side * 160, 205)], fill=ink, width=30, joint="curve")
        ear = sorted((512 + side * 125, 512 + side * 310))
        oval((ear[0], 345, ear[1], 440))
    oval((347, 285, 677, 700))
    for side in (-1, 1):  # lunettes de la vache normande, puis les yeux
        oval((512 + side * 80 - 62, 385, 512 + side * 80 + 62, 505), fill=ink)
        oval((512 + side * 80 - 24, 420, 512 + side * 80 + 24, 468), fill=WHITE, width=0)
        oval((512 + side * 80 - 10, 436, 512 + side * 80 + 10, 462), fill=ink, width=0)
    oval((372, 570, 652, 750))
    for side in (-1, 1):
        oval((512 + side * 62 - 24, 625, 512 + side * 62 + 24, 685), fill=ink, width=0)
    for x, y, s in ((250, 640, 26), (775, 625, 20), (730, 270, 30), (285, 260, 18)):
        d.line((x - s, y, x + s, y), fill=ink, width=8)
        d.line((x, y - s, x, y + s), fill=ink, width=8)
    finish(im, ink, "marguerite")


def deep_field():
    """Des galaxies de l'atlas semées sur le médaillon."""
    ink = (44, 36, 92)
    atlas = Image.open(ROOT / "img/gen/galaxies-atlas.webp").convert("RGB")
    cell = atlas.width // 4
    sky = Image.new("RGB", (760, 760), (0, 0, 0))
    spots = [(250, 200, 300), (540, 300, 210), (330, 500, 240), (570, 540, 170), (130, 390, 150),
             (480, 110, 130), (200, 610, 110), (420, 340, 90), (650, 420, 100), (440, 660, 120), (110, 230, 90)]
    for i, (x, y, size) in zip((0, 1, 3, 2, 6, 13, 8, 5, 11, 12, 7), spots):
        cx, cy = i % 4 * cell, i // 4 * cell
        galaxy = atlas.crop((cx, cy, cx + cell, cy + cell)).resize((size, size), Image.LANCZOS)
        layer = Image.new("RGB", sky.size)
        layer.paste(galaxy, (x - size // 2, y - size // 2))
        sky = ImageChops.lighter(sky, layer)
    d = ImageDraw.Draw(sky)
    rnd = random.Random("deep-field")
    for _ in range(140):
        x, y, r = rnd.uniform(0, 760), rnd.uniform(0, 760), rnd.choice((1.5, 2, 2, 3.5))
        d.ellipse((x - r, y - r, x + r, y + r), fill=WHITE)
    tmp = OUT / "_deep.png"
    sky.filter(ImageFilter.UnsharpMask(4, 80)).save(tmp)
    disc("deep-field", tmp.relative_to(ROOT), ink)
    tmp.unlink()


def star(name, ink):
    """L'astre recadré dans sa vue du simulateur, au-dessus du vaisseau."""
    view = Image.open(ROOT / f"img/etoiles/{name}.webp").convert("RGB")
    x, y, side = STAR_CROPS.get(name, (480, 198, 400))
    tmp = OUT / "_star.png"
    view.crop((x - side // 2, y - side // 2, x + side // 2, y + side // 2)).save(tmp)
    disc(name, tmp.relative_to(ROOT), ink)
    tmp.unlink()


def voyage(name, view, ink, box):
    """Voyages commentés : une capture du simulateur (art/raw/voyages/tampon-*.png), sans interface."""
    path = ROOT / f"art/raw/voyages/tampon-{view}.png"
    if not path.exists():  # capture non versionnée : le tampon déjà fait est gardé
        return
    x, y, side = box
    tmp = OUT / "_voyage.png"
    Image.open(path).convert("RGB").crop((x - side // 2, y - side // 2, x + side // 2, y + side // 2)).save(tmp)
    disc(name, tmp.relative_to(ROOT), ink)
    tmp.unlink()


MARS_CROPS = {"mars-survol": (480, 360, 480), "curiosity": (290, 345, 560), "perseverance": (290, 345, 560),
              "opportunity": (262, 410, 440), "spirit": (262, 410, 440), "sojourner": (245, 385, 320), "insight": (270, 350, 520), "zhurong": (262, 410, 440)}


def mars(name, ink):
    """Survol de Mars : le paysage ou le robot, tiré de img/survol/ (captures du simulateur, 960 × 640)."""
    x, y, side = MARS_CROPS[name]
    tmp = OUT / "_mars.png"
    Image.open(ROOT / f"img/survol/{name}.webp").convert("RGB").crop((x - side // 2, y - side // 2, x + side // 2, y + side // 2)).save(tmp)
    disc(name, tmp.relative_to(ROOT), ink)
    tmp.unlink()


# Centre et côté du carré à garder, quand l'astre est tout petit
STAR_CROPS = {"rx-j1856": (480, 295, 150), "hess-j1731": (480, 295, 150), "psr-b1257": (480, 290, 220),
              "sgr-1806-20": (480, 275, 250), "cygnus-x-1": (480, 225, 330), "didymos": (482, 206, 270)}


if __name__ == "__main__":
    pluto()
    lagrange()
    disc("carina-nebula", "img/gen/carina.webp", (128, 72, 34), 1.15)
    disc("milky-way-core", "img/gen/milkyway-core.webp", (30, 52, 92), 1.1)
    disc("large-magellanic-cloud", "img/gen/lmc.webp", (116, 38, 82), 1.1)
    disc("fornax-a", "img/gen/fornax-a.webp", (58, 80, 52), 1.1)
    deep_field()
    disc("wormhole", "img/gen/gx/vortex.webp", (78, 48, 128), 1.08)
    marguerite()
    disc("proxima", "img/gen/proxima/b.webp", (140, 52, 40), 1.1)
    disc("kepler-90", "img/gen/kepler90/h.webp", (40, 40, 110), 1.1)
    disc("hd-100546", "img/gen/hd100546/b.webp", (150, 58, 22), 1.1)
    disc("ton-618", "img/gen/blackhole-ton618.webp", (28, 56, 130), 1.35)
    star("didymos", (92, 78, 62))
    for name, ink in {
        "mars-survol": (138, 52, 24), "curiosity": (150, 74, 20), "perseverance": (40, 88, 110), "opportunity": (120, 72, 30),
        "spirit": (36, 80, 74), "sojourner": (92, 52, 112), "insight": (30, 84, 130), "zhurong": (150, 38, 34),
    }.items():
        mars(name, ink)
    for name, ink in {
        "epsilon-eridani": (150, 86, 26), "sirius": (52, 74, 110), "blue-dwarf": (30, 78, 140), "luhman-16": (122, 48, 30),
        "kapteyn": (150, 66, 30), "alcyone": (36, 70, 138), "aldebaran": (156, 72, 22), "rigel": (32, 62, 128),
        "betelgeuse": (152, 42, 26), "vy-canis-majoris": (134, 28, 28), "gamma-velorum": (84, 58, 148), "rx-j1856": (44, 66, 104),
        "psr-b1257": (24, 88, 122), "sgr-1806-20": (104, 44, 132), "cygnus-x-1": (120, 62, 24), "hess-j1731": (24, 104, 84),
    }.items():
        star(name, ink)
    voyage("voyage-planetes", "terre", (24, 84, 132), (468, 352, 720))
    voyage("voyage-saturne", "mimas", (92, 74, 48), (468, 352, 780))
    voyage("voyage-jupiter", "io", (150, 92, 20), (468, 352, 720))
    voyage("voyage-kuiper", "arrokoth", (136, 46, 36), (468, 352, 580))
