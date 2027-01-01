#!/usr/bin/env python3
"""Relief à cratères des petits corps de Kuiper (numpy, scipy, Pillow), sans couture et sans ombre peinte.

Sortie : img/gen/kuiper/relief.webp, quatre cases en gris : pente en x, pente en y / teinte, hauteur.
js/Relief.js les recompose ; le même relief habille les rochers, Arrokoth et Éris.
"""
import pathlib

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

N = 1024
OUT = pathlib.Path("img/gen/kuiper/relief.webp")
rng = np.random.default_rng(2006)
yy, xx = np.mgrid[0:N, 0:N] / N


def bruit(beta, bas=1, haut=N):
    """Bruit fractal qui se raccorde sur ses quatre bords."""
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    f[0, 0] = 1
    amp = np.where((f >= bas) & (f <= haut), f ** (-beta / 2), 0)
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    return a / a.std()


h = bruit(3.4, 2) * 0.008
teinte = bruit(2.4, 2, 90) * 0.085

# Cratères, du plus grand au plus petit : les nouveaux effacent ce qu'ils recouvrent
rayons = np.sort(0.0042 * rng.random(1500) ** (-1 / 1.75))[::-1]
rayons = np.minimum(rayons, 0.12)
for r in rayons:
    cx, cy = rng.random(2)
    age = rng.random() ** 0.8  # 0 : ancien, presque comblé ; 1 : frais
    dx = (xx - cx + 0.5) % 1 - 0.5
    dy = (yy - cy + 0.5) % 1 - 0.5
    d = np.hypot(dx, dy)
    m = d < r * 3
    a = np.arctan2(dy[m], dx[m])
    p1, p2, p3 = rng.random(3) * 6.28
    u = d[m] / (r * (1 + 0.07 * np.sin(2 * a + p1) + 0.05 * np.sin(3 * a + p2) + 0.025 * np.sin(7 * a + p3)))
    fond = h[m][u < 1.1].mean() if (u < 1.1).any() else 0
    bol = np.where(u < 1, (u ** 2.4 - 1) * 0.34 * r, 0)
    levre = 0.085 * r * np.where(u < 1, np.exp(-((u - 1) / 0.16) ** 2), np.exp(-(u - 1) / 0.32))
    efface = np.clip((1.12 - u) / 0.25, 0, 1) * 0.8 * age
    h[m] = h[m] * (1 - efface) + fond * efface + (bol + levre) * (0.25 + 0.75 * age)
    if age > 0.55:
        rais = 0.5 + 0.5 * np.sin(a * rng.integers(7, 15) + p1) * np.sin(a * 5 + p2)
        teinte[m] += (age - 0.5) * 0.3 * (np.exp(-np.abs(u - 0.95) * 2.6) * (0.55 + 0.45 * rais))
    else:
        teinte[m] -= 0.07 * np.clip(1 - u, 0, 1)

# Cailloux et poussière
h += np.maximum(bruit(1.2, 60, 260) - 1.6, 0) * 0.0009 + bruit(1.9, 40) * 0.0002
h = gaussian_filter(h, 0.6, mode="wrap")
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2
sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2
print("pentes", np.percentile(np.abs(sx), [50, 90, 99, 99.9]), "h", h.min(), h.max())
teinte += bruit(1.3, 30) * 0.022 + np.clip(h - gaussian_filter(h, 9, mode="wrap"), -0.01, 0.01) * 9
haut = (h - np.percentile(h, 0.5)) / np.ptp(np.percentile(h, [0.5, 99.5]))
carte = np.block([[0.5 + sx / 2.4, 0.5 + sy / 2.4], [0.5 + teinte, haut]])
im = Image.fromarray((np.clip(carte, 0, 1) * 255 + 0.5).astype(np.uint8), "L").convert("RGB")
im.save(OUT, quality=80, method=6)
im.save("/tmp/relief.png")
print(OUT.stat().st_size // 1024, "Ko")
