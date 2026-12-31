#!/usr/bin/env python3
"""Cartes haute définition des voyages commentés (numpy, Pillow).

Sources (domaine public), à télécharger dans art/raw/voyages/ :
- Cassini, cartes en couleurs 2014 (NASA/JPL-Caltech/SSI/LPI) : https://images-assets.nasa.gov/image/<PIA>/<PIA>~orig.jpg
  PIA18434 Dioné, PIA18435 Encelade, PIA18436 Japet, PIA18437 Mimas, PIA18438 Rhéa, PIA18439 Téthys
- PIA22770 Titan sous la brume (Cassini VIMS), PIA11707 Pluton en couleurs (New Horizons)
- USGS, https://planetarymaps.usgs.gov/mosaic/ :
  Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif, Europa_Voyager_GalileoSSI_global_mosaic_500m.tif,
  Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif, Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif,
  Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif

Toutes les cartes sortent avec la longitude 180° au centre : le bord de l'image fait face à la planète.
Les couleurs de Cassini vont de l'ultraviolet à l'infrarouge : elles sont ramenées près du gris que verrait l'œil.
Les régions jamais photographiées (sud de Pluton et de Charon, surtout) sont remplies par un dégradé flou, sans détail inventé."""
import pathlib
import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
RAW = pathlib.Path("art/raw/voyages")
OUT = pathlib.Path("img/gen/voyages")
W, H = 4096, 2048


def charge(nom, roll=False):
    im = Image.open(next(RAW.glob(nom + "*"))).convert("RGB").resize((W, H), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    return np.roll(a, W // 2, axis=1) if roll else a


def flou(a, r):
    """Flou presque gaussien (trois moyennes glissantes) qui fait le tour de la carte."""
    a = a.astype(np.float64)
    n = max(1, round(r))
    for _ in range(3):
        for axe, mode in ((1, "wrap"), (0, "edge")):
            marge = [(0, 0)] * 3
            marge[axe] = (n + 1, n)
            c = np.cumsum(np.pad(a, marge, mode=mode), axis=axe)
            t = c.shape[axe]
            a = (np.take(c, range(2 * n + 1, t), axis=axe) - np.take(c, range(0, t - 2 * n - 1), axis=axe)) / (2 * n + 1)
    return a.astype(np.float32)


def comble(a, seuil=0.012, bord=14):
    """Remplit les zones sans image (noires) à partir de leur voisinage, de plus en plus flou."""
    vide = (a.max(axis=2) < seuil).astype(np.float32)[..., None]
    vide = (flou(vide, 3) > 0.5).astype(np.float32)          # les ombres isolées ne sont pas des trous
    if vide.sum() == 0:
        return a
    plein = 1 - (flou(vide, bord) > 0.02).astype(np.float32)
    fond = np.zeros_like(a)
    reste = np.ones_like(plein)
    for r in (24, 60, 140, 320, 700):
        poids = flou(plein, r)
        part = np.clip(poids * 6, 0, 1) * reste
        fond += flou(a * plein, r) / np.maximum(poids, 1e-4) * part
        reste -= part
    fond += (a * plein).sum(axis=(0, 1)) / plein.sum() * reste
    m = flou(plein, bord)
    m = np.clip((m - 0.5) * 2, 0, 1) * plein
    return a * m + fond * (1 - m)


def sature(a, k):
    g = (a * [0.3, 0.59, 0.11]).sum(axis=2, keepdims=True)
    return g + (a - g) * k


def niveaux(a, bas, haut, gamma=1.0):
    """Étale les tons entre deux centiles."""
    g = a.mean(axis=2)
    lo, hi = np.percentile(g[H // 8:-H // 8], [bas, haut])
    return np.clip((a - lo) / (hi - lo), 0, 1.15) ** gamma


def egalise(a, r=420, force=0.7):
    """Atténue les différences d'éclairage entre les images d'une mosaïque."""
    g = a.mean(axis=2, keepdims=True)
    f = flou(g, r)
    return a * (1 + force * (f.mean() / np.maximum(f, 0.03) - 1))


def rampe(a, *tons):
    """Teinte une carte en gris : (position, (r, v, b))."""
    g = np.clip(a.mean(axis=2), 0, 1)
    x = [t[0] for t in tons]
    return np.stack([np.interp(g, x, [t[1][c] / 255 for t in tons]) for c in range(3)], axis=2)


def cassini(pia, saturation, teinte=(1, 1, 1), bas=0.3, haut=99.5, plancher=0.12, plafond=0.95):
    a = sature(charge(pia), saturation)
    return (plancher + (plafond - plancher) * np.clip(niveaux(a, bas, haut), 0, 1)) * teinte


def europe():
    a = egalise(comble(charge("Europa")), force=0.5)
    return rampe(niveaux(a, 0.5, 99.6, 0.95), (0, (92, 56, 40)), (0.35, (150, 108, 82)), (0.6, (205, 184, 158)), (1, (246, 243, 236)))


def ganymede():
    a = sature(egalise(comble(charge("Ganymede")), force=0.35), 0.55)
    return (0.12 + 0.86 * np.clip(niveaux(a, 0.5, 99.6, 0.85), 0, 1)) * [1.02, 0.98, 0.92]


def callisto():
    a = egalise(comble(charge("Callisto"), 0.03), r=300, force=0.85)
    return rampe(niveaux(a, 0.5, 99.8, 0.85), (0, (38, 32, 27)), (0.4, (104, 90, 74)), (0.75, (176, 163, 143)), (1, (240, 236, 226)))


def io():
    a = sature(charge("Io_"), 0.72) * [1.06, 1.03, 0.94]
    return 0.06 + 0.9 * np.clip(niveaux(a, 0.2, 99.8, 0.85), 0, 1)


def charon():
    a = comble(charge("Charon", roll=True), 0.02)
    a = egalise(a, r=170, force=0.85)                           # le pôle était en lumière rasante
    a = 0.14 + 0.76 * np.clip(niveaux(a, 0.5, 99.6), 0, 1)
    lat = np.linspace(90, -90, H)[:, None, None]
    rouge = np.clip((lat - 58) / 22, 0, 1)                     # Mordor Macula
    a = a.mean(axis=2, keepdims=True)
    return a * (np.array([1.0, 0.97, 0.94]) * (1 - rouge) + np.array([1.05, 0.72, 0.58]) * rouge) + 0.05 * rouge


def pluton():
    a = comble(charge("PIA11707"), 0.03)
    return np.clip(sature(a, 0.95) * [0.9, 0.85, 0.8], 0, 1)


def titan():
    a = niveaux(charge("PIA22770"), 0.5, 99.5)
    return rampe(a, (0, (96, 56, 20)), (0.5, (176, 116, 50)), (1, (226, 168, 92)))


def raccord(nom):
    """Surfaces carrées de Gemini : les bords sont fondus avec l'image décalée, pour se répéter sans couture."""
    a = np.asarray(Image.open(RAW / f"{nom}.png").convert("RGB").resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
    n = len(a)
    b = np.roll(a, (n // 2, n // 2), axis=(0, 1))
    x = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * 0.16)
    m = np.clip(np.minimum(x[:, None], x[None, :]), 0, 1)
    m = (m * m * (3 - 2 * m))[..., None]
    a = a * m + b * (1 - m)
    dossier = pathlib.Path("img/gen/kuiper")
    dossier.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(dossier / f"{nom}.webp", quality=82, method=6)
    print(nom, (dossier / f"{nom}.webp").stat().st_size // 1024, "Ko")


CARTES = {
    "mimas": lambda: cassini("PIA18437", 0.12, (1.0, 0.99, 0.97), plancher=0.14, plafond=0.88),
    "enceladus": lambda: cassini("PIA18435", 0.6, (0.98, 1.0, 1.02), plancher=0.42, plafond=1.0),
    "tethys": lambda: cassini("PIA18439", 0.12, (1.0, 0.99, 0.97), plancher=0.2, plafond=0.96),
    "dione": lambda: cassini("PIA18434", 0.14, (1.0, 0.985, 0.96), plancher=0.12, plafond=0.97),
    "rhea": lambda: cassini("PIA18438", 0.14, (1.0, 0.98, 0.95), plancher=0.14, plafond=0.93),
    "iapetus": lambda: cassini("PIA18436", 0.5, (1.03, 0.98, 0.9), haut=99.7, plancher=0.2, plafond=0.97),
    "titan": titan,
    "io": io,
    "europa": europe,
    "ganymede": ganymede,
    "callisto": callisto,
    "charon": charon,
    "pluto": pluton,
}

KUIPER = ("haumea", "makemake", "eris", "arrokoth")  # art/raw/voyages/<nom>.png, vues d'artiste

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for nom in sys.argv[1:] or [*CARTES, *KUIPER]:
        if nom in KUIPER:
            raccord(nom)
            continue
        a = CARTES[nom]()
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
        im.save(OUT / f"{nom}.webp", quality=74, method=6)
        print(nom, (OUT / f"{nom}.webp").stat().st_size // 1024, "Ko")
