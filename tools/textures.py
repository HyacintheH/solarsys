#!/usr/bin/env python3
"""Convertit art/raw/ en textures web dans img/gen/ (Pillow + numpy)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "art/raw", ROOT / "img/gen"


def source(name):
    for ext in ("png", "jpg", "jpeg", "webp"):
        p = RAW / f"{name}.{ext}"
        if p.exists():
            return Image.open(p)
    print(f"absent : {name}")
    return None


def save(arr_or_img, name, q=82):
    im = arr_or_img if isinstance(arr_or_img, Image.Image) else Image.fromarray(
        np.clip(arr_or_img + 0.5, 0, 255).astype(np.uint8))
    path = OUT / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=q, method=5)
    print(f"{path.relative_to(ROOT)}  {im.size[0]}x{im.size[1]}  {path.stat().st_size // 1024} Ko")


def arr(im, size):
    return np.asarray(im.convert("RGB").resize(size, Image.LANCZOS), np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wrap_axis(a, axis, frac):
    """Raccorde les deux bords opposés par fondu enchaîné."""
    a = np.moveaxis(a, axis, 0)
    n = int(a.shape[0] * frac)
    t = smooth(0, 1, np.linspace(0, 1, n))[:, None, None]
    out = a[:-n].copy()
    out[:n] = a[-n:] * (1 - t) + a[:n] * t
    return np.moveaxis(out, 0, axis)


def sphere_map(name, size=(4096, 2048), q=82):
    im = source(name)
    if not im:
        return
    w, h = im.size
    cw = min(w, h * 2)
    im = im.crop(((w - cw) // 2, 0, (w + cw) // 2, h))
    a = wrap_axis(np.asarray(im.convert("RGB"), np.float32), 1, 0.06)
    n = int(a.shape[0] * 0.08)
    for sl, ramp in ((slice(0, n), np.linspace(0, 1, n)), (slice(-n, None), np.linspace(1, 0, n))):
        edge = a[0 if sl.start == 0 else -1].mean(axis=0)
        t = smooth(0, 1, ramp)[:, None, None]
        a[sl] = edge * (1 - t) + a[sl] * t
    save(np.asarray(Image.fromarray(a.astype(np.uint8)).resize(size, Image.LANCZOS), np.float32), name, q)


def isolate(a):
    """Noir pur en périphérie."""
    a = np.clip(a - 7, 0, None) * (255 / 248)
    a *= smooth(0, 14, a.max(axis=2))[..., None] * 0.6 + 0.4
    h, w = a.shape[:2]
    y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
    return a * (1 - smooth(0.80, 0.99, np.hypot(x, y)))[..., None]


def cosmic(name):
    im = source(name)
    if im:
        save(isolate(arr(im, (2048, 2048))), name)


def galaxies():
    im = source("galaxies-atlas")
    if not im:
        return
    a = arr(im, (2048, 2048))
    for j in range(4):
        for i in range(4):
            cell = a[j * 512:(j + 1) * 512, i * 512:(i + 1) * 512]
            cell[:] = isolate(np.clip(cell - 8, 0, None))
    save(a, "galaxies-atlas")


def clouds():
    im = source("clouds-atlas")
    if not im:
        return
    a = arr(im, (2048, 2048))
    for k in range(4):
        cell = a[k // 2 * 1024:, k % 2 * 1024:][:1024, :1024]
        cell = cell[24:-24, 24:-24]  # retire les traits de grille
        lum = cell.mean(axis=2)
        alpha = np.clip((lum - 16) / 190, 0, 1)
        y, x = np.mgrid[-1:1:976j, -1:1:976j]
        alpha *= 1 - smooth(0.82, 0.99, np.maximum(abs(x), abs(y)))
        color = np.clip(cell / np.maximum(alpha, 0.35)[..., None], 0, 255)
        rgba = np.dstack([color, alpha * 255]).astype(np.uint8)
        save(Image.fromarray(rgba, "RGBA").resize((512, 512), Image.LANCZOS), f"cloud-{k + 1}", 86)


def lowpass(a, radius):
    """Flou large et périodique (FFT)."""
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * radius) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (g[..., None] if a.ndim == 3 else g), axes=(0, 1)))


def tile(name, bump=True):
    im = source(name)
    if not im:
        return
    a = arr(im, (1152, 1152))
    a = wrap_axis(wrap_axis(a, 0, 1 / 9), 1, 1 / 9)
    low = lowpass(a, 90)
    a = np.clip(a - low + low.mean(axis=(0, 1)), 0, 255)
    save(a, name)
    if bump:
        lum = a.mean(axis=2)
        b = np.clip(128 + (lum - lowpass(lum, 12)) * 1.6, 0, 255)
        save(np.repeat(b[..., None], 3, axis=2), f"{name}-bump")
    if name == "hull":
        rough = np.clip(100 + (lum - lum.mean()) * -0.8, 70, 130)
        save(np.repeat(rough[..., None], 3, axis=2), "hull-rough")


def keyed(name, size, wrap=False):
    """Découpe un fond magenta uni (#FF00FF) : horizon et planche d'arbres du décollage."""
    im = source(name)
    if not im:
        return
    # On garde la bande du bas, au format voulu, sans écraser une image trop haute
    band = im.width * size[1] // size[0]
    if im.height > band:
        im = im.crop((0, im.height - band, im.width, im.height))
    a = arr(im, size)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    excess = np.clip(np.minimum(r, b) - g, 0, 255)
    alpha = 1 - smooth(30, 110, excess)
    a[..., 0] = r - excess * (r > g)  # retire le liseré magenta
    a[..., 2] = b - excess * (b > g)
    if wrap:
        rgba = wrap_axis(np.dstack([a, alpha * 255]), 1, 0.06)
    else:
        rgba = np.dstack([a, alpha * 255])
    if name == "horizon":  # trouée vers la Manche au milieu du panorama
        u = np.linspace(0, 1, rgba.shape[1])
        rgba[..., 3] *= smooth(0.04, 0.12, np.abs(u - 0.5))[None, :]
    im = Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), "RGBA")
    save(im.resize(size, Image.LANCZOS), name, 86)


def plain(name, size, q=82):
    im = source(name)
    if im:
        save(im.convert("RGB").resize(size, Image.LANCZOS), name, q)


PLANETS = {  # sortie : (source, largeur)
    "earth": ("8k_earth_daymap", 4096), "earth-night": ("8k_earth_nightmap", 4096),
    "earth-clouds": ("8k_earth_clouds", 4096), "mars": ("8k_mars", 4096),
    "jupiter": ("8k_jupiter", 4096), "saturn": ("8k_saturn", 4096),
    "moon": ("8k_moon", 2048), "mercury": ("8k_mercury", 2048),
    "venus": ("4k_venus_atmosphere", 2048), "uranus": ("2k_uranus", 2048),
    "neptune": ("2k_neptune", 2048),
}


def planets():
    for out, (src, width) in PLANETS.items():
        im = source(f"planets/{src}")
        if im:
            width = min(width, im.width)
            save(im.convert("RGB").resize((width, width // 2), Image.LANCZOS), f"planets/{out}",
                 68 if out == "earth-clouds" else 84)
    ring = source("planets/8k_saturn_ring_alpha")
    if ring:
        save(ring.convert("RGBA").resize((2048, 64), Image.LANCZOS), "planets/saturn-ring", 90)


if __name__ == "__main__":
    sphere_map("skybox", q=88)
    sphere_map("sun", (2048, 1024))
    for n in ("orion", "pillars", "carina", "milkyway-core", "lmc", "andromeda", "fornax-a"):
        cosmic(n)
    galaxies()
    clouds()
    for n in ("grass", "hull", "heatshield", "asteroid", "stone"):
        tile(n)
    plain("terrain", (2048, 2048), 86)
    keyed("horizon", (4096, 512), wrap=True)
    keyed("trees-atlas", (2048, 512))
    plain("colombage", (1024, 768), 86)
    plain("pad-concrete", (2048, 2048), 84)
    plain("orbit-view", (2048, 2048))
    planets()
    print(f"total : {sum(p.stat().st_size for p in OUT.rglob('*.webp')) / 1e6:.1f} Mo")
