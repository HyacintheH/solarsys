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


def key_magenta(im):
    """RGBA à partir d'une image sur fond magenta uni (#FF00FF)."""
    a = np.asarray(im.convert("RGB"), np.float32).copy()
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    excess = np.clip(np.minimum(r, b) - g, 0, 255)
    alpha = 1 - smooth(30, 110, excess)
    a[..., 0] = r - excess * (r > g)  # retire le liseré magenta
    a[..., 2] = b - excess * (b > g)
    return np.dstack([a, alpha * 255])


def save_rgba(rgba, name, q=86):
    """Étale les couleurs sous la transparence : pas de liseré sombre dans les mipmaps."""
    rgb, alpha = rgba[..., :3].copy(), rgba[..., 3] / 255
    solid = alpha > 0.5
    for radius in (4, 16, 64):
        weight = lowpass(solid.astype(np.float32), radius)
        spread = lowpass(rgb * solid[..., None], radius) / np.maximum(weight, 1e-4)[..., None]
        todo = ~solid & (weight > 0.01)
        rgb[todo] = spread[todo]
        solid = solid | todo
    rgb[~solid] = rgba[..., :3][alpha > 0.5].mean(axis=0)
    out = np.clip(np.dstack([rgb, alpha * 255]) + 0.5, 0, 255).astype(np.uint8)
    path = OUT / f"{name}.webp"
    Image.fromarray(out, "RGBA").save(path, "WEBP", quality=q, method=5, exact=True)
    print(f"{path.relative_to(ROOT)}  {out.shape[1]}x{out.shape[0]}  {path.stat().st_size // 1024} Ko")


def horizon():
    """Panorama : la bande du bas au format 8:1, voilée d'un peu de brume au loin."""
    im = source("horizon")
    if not im:
        return
    im = im.crop((0, max(0, im.height - im.width // 8), im.width, im.height))
    rgba = key_magenta(im.resize((4096, 512), Image.LANCZOS))
    haze = (0.42 * (1 - smooth(0.45, 0.95, np.linspace(0, 1, 512))))[:, None, None]
    rgba[..., :3] = rgba[..., :3] * (1 - haze) + np.array([200, 205, 205], np.float32) * haze
    save_rgba(rgba, "horizon")


def trees():
    """Quatre arbres détourés puis rangés chacun dans sa case de 512 px."""
    im = source("trees-atlas")
    if not im:
        return
    rgba = key_magenta(im)
    # au contour des feuilles, il reste un voile rosé du fond : on le ramène vers le vert
    edge = lowpass((rgba[..., 3] / 255).astype(np.float32), 3) < 0.9
    green = rgba[..., 1][edge]
    rgba[..., 0][edge] = np.minimum(rgba[..., 0][edge], green * 1.08)
    rgba[..., 2][edge] = np.minimum(rgba[..., 2][edge], green * 0.8)
    solid = rgba[..., 3] > 128
    columns = np.flatnonzero(solid.sum(axis=0) > 3)
    runs = np.split(columns, np.flatnonzero(np.diff(columns) > 12) + 1)
    runs = [r for r in runs if len(r) > 60]
    if len(runs) != 4:
        print(f"trees-atlas : 4 arbres attendus, {len(runs)} trouvés")
        return
    atlas = Image.new("RGBA", (2048, 512))
    for k, run in enumerate(runs):
        cut = rgba[:, run[0]:run[-1] + 1]
        rows = np.flatnonzero((cut[..., 3] > 128).sum(axis=1) > 3)
        tree = Image.fromarray(np.clip(cut[rows[0]:rows[-1] + 1], 0, 255).astype(np.uint8), "RGBA")
        if k == 3:  # la haie garde de l'air au-dessus : elle reste basse dans le paysage
            size = (504, 370)
        else:
            f = min(504 / tree.width, 508 / tree.height)
            size = (round(tree.width * f), round(tree.height * f))
        tree = tree.resize(size, Image.LANCZOS)
        atlas.paste(tree, (k * 512 + (512 - size[0]) // 2, 512 - size[1]))
    save_rgba(np.asarray(atlas, np.float32), "trees-atlas")


def facade():
    """Façade à colombages : on retire le bas du pignon, puis on ramène au carré."""
    im = source("colombage")
    if im:
        im = im.crop((0, round(im.height * 0.077), im.width, im.height))
        save(im.convert("RGB").resize((1024, 1024), Image.LANCZOS), "colombage", 84)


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


def exoplanets():
    """Cartes des planètes d'autres systèmes (les dossiers trappist/ viennent de textures_carnet.py)."""
    for system, letters in (("proxima", "bd"), ("kepler90", "bcidefgh")):
        for letter in letters:
            sphere_map(f"{system}/{letter}", (1024, 512))


if __name__ == "__main__":
    exoplanets()
    sphere_map("skybox", q=88)
    sphere_map("sun", (2048, 1024))
    for n in ("orion", "pillars", "carina", "milkyway-core", "lmc", "andromeda", "fornax-a"):
        cosmic(n)
    galaxies()
    clouds()
    for n in ("grass", "hull", "heatshield", "asteroid", "stone"):
        tile(n)
    plain("terrain", (2048, 2048), 86)
    horizon()
    trees()
    facade()
    plain("pad-concrete", (1536, 1536), 78)
    plain("orbit-view", (2048, 2048))
    planets()
    print(f"total : {sum(p.stat().st_size for p in OUT.rglob('*.webp')) / 1e6:.1f} Mo")
