#!/usr/bin/env python3
"""Relief de Mars pour le survol (js/SurvolMars.js), à partir de la carte d'altitude MOLA de la NASA.

Source : megt90n000eb.img (MGS MOLA MEGDR, 16 points par degré, domaine public), jointe à la release
« donnees » du dépôt. Usage : python3 tools/relief_mars.py chemin/megt90n000eb.img

Écrit data/mars/relief-5760.bin (ordinateurs) et relief-2880.bin (téléphones) : altitudes par pas de
20 m, chaque point remplacé par son écart à la valeur prédite par ses voisins, le tout en gzip.
js/TuileMars.js fait le chemin inverse. Un entier sur 16 bits par point : octets faibles, puis forts."""
import gzip
import pathlib
import sys

import numpy as np

STEP = 20
OUT = pathlib.Path(__file__).resolve().parent.parent / "data/mars"


def encode(heights, name):
    q = np.round(heights / STEP).astype(np.int32)
    left = np.zeros_like(q)
    left[:, 1:] = q[:, :-1]
    up = np.zeros_like(q)
    up[1:] = q[:-1]
    corner = np.zeros_like(q)
    corner[1:, 1:] = q[:-1, :-1]
    guess = np.clip(left + up - corner, np.minimum(left, up), np.maximum(left, up))
    gap = q - guess
    code = np.where(gap >= 0, 2 * gap, -2 * gap - 1)
    assert code.max() < 65536
    raw = (code & 255).astype(np.uint8).tobytes() + (code >> 8).astype(np.uint8).tobytes()
    path = OUT / name
    path.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f"{name} : {path.stat().st_size / 1e6:.2f} Mo")


def main():
    full = np.fromfile(sys.argv[1], ">i2").reshape(2880, 5760).astype(np.float64)
    OUT.mkdir(parents=True, exist_ok=True)
    encode(full, "relief-5760.bin")
    encode(full.reshape(1440, 2, 2880, 2).mean((1, 3)), "relief-2880.bin")


if __name__ == "__main__":
    main()
