#!/usr/bin/env python3
"""Cartes haute définition des voyages commentés.

Télécharger la mosaïque Cassini d'Encelade (domaine public, environ 100 Mo) dans art/raw/enceladus.tif :
https://planetarymaps.usgs.gov/mosaic/Enceladus_Cassini_mosaic_global_110m.tif
puis lancer ce script (Pillow) et mettre "carte": "voyages/enceladus" dans data/voyages.json."""
import pathlib

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
out = pathlib.Path("img/gen/voyages")
out.mkdir(parents=True, exist_ok=True)
carte = Image.open("art/raw/enceladus.tif").convert("RGB").resize((4096, 2048), Image.LANCZOS)
carte.save(out / "enceladus.webp", quality=82, method=6)
print(out / "enceladus.webp", (out / "enceladus.webp").stat().st_size // 1024, "Ko")
