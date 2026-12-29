#!/usr/bin/env python3
"""Surface de HD 100546 b, calculée (Pillow + numpy) : une géante incandescente, bandes et tourbillons.
Vue d'artiste : personne n'a encore vu la surface de cette planète."""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "img/gen/hd100546/b.webp"
W, H = 2048, 1024
rng = np.random.default_rng(100546)
GRID = rng.random((64, 64, 64))


def noise(p):
    i = np.floor(p).astype(int)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                k = GRID[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64]
                out = out + k * abs(1 - dx - f[..., 0]) * abs(1 - dy - f[..., 1]) * abs(1 - dz - f[..., 2])
    return out


def fbm(p, octaves=5):
    return sum(noise(p * 2.03 ** o + 17 * o) * 0.5 ** o for o in range(octaves)) / (2 - 0.5 ** (octaves - 1))


# Points sur la sphère : la carte se raccorde sans couture, pôles compris
lon, lat = np.meshgrid(np.linspace(0, 2 * np.pi, W, endpoint=False), np.linspace(np.pi / 2, -np.pi / 2, H))
p = np.stack([np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)], -1) + 5
warp = np.stack([fbm(p * 2.2 + s, 4) for s in (0, 9, 23)], -1) - 0.5
q = p + warp * 0.75
flow = q * np.array([2.6, 9.0, 2.6])  # étiré le long des bandes
detail = fbm(flow + warp * 3, 6)
bands = 0.5 + 0.5 * np.sin(q[..., 1] * 15 + 3.5 * (detail - 0.5))
veins = 1 - np.abs(fbm(q * np.array([5, 13, 5]) + 40, 5) - 0.5) * 7
v = 0.42 * bands + 0.75 * (detail - 0.5) + 0.32 * np.clip(veins, 0, 1) ** 2 + 0.16
v = np.clip((v - np.percentile(v, 1)) / (np.percentile(v, 99.5) - np.percentile(v, 1)), 0, 1)

stops = np.array([0, 0.25, 0.5, 0.72, 0.9, 1])
colors = np.array([(38, 10, 14), (96, 26, 20), (168, 58, 26), (226, 106, 36), (255, 170, 78), (255, 226, 160)])
rgb = np.stack([np.interp(v, stops, colors[:, c]) for c in range(3)], -1)
OUT.parent.mkdir(parents=True, exist_ok=True)
Image.fromarray(rgb.astype("uint8")).save(OUT, quality=84, method=6)
print(OUT.name, OUT.stat().st_size // 1024, "Ko")
