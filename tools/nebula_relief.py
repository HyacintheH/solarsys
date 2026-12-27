#!/usr/bin/env python3
"""Prépare les nébuleuses en volume (js/NebulaVolume.js) à partir de leur image de img/gen/.

Pour chaque nébuleuse : `<nom>-matter.webp` (matière dense ou filaments), `<nom>-gas.webp` (gaz
diffus), `<nom>-relief.webp` (R : demi-épaisseur de la matière, V : profondeur de son axe ou du
gaz, B : densité du gaz) et `<nom>-stars.json` (étoiles retirées : x, y, taille, r, v, b).
Prérequis : pip install opencv-python-headless numpy
"""
import json
import pathlib
import cv2
import numpy as np

OUT = pathlib.Path("img/gen/nebula")
N = 1024
RELIEF = 512
DEPTH = 0.16  # demi-épaisseur codée par 255, en largeur d'image


def split_stars(bgr, spiked):
    """Une ouverture morphologique efface les petits points brillants ; la différence donne les étoiles."""
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
    diff = cv2.subtract(bgr, cv2.morphologyEx(bgr, cv2.MORPH_OPEN, kernel)).min(axis=2)
    count, _, stats, centers = cv2.connectedComponentsWithStats((diff > 42).astype(np.uint8))
    hole = np.zeros(diff.shape, np.uint8)
    stars = []
    for i in range(1, count):
        w, h, area = stats[i][2:5]
        # Une étoile est petite et ronde ; un liseré de gaz est allongé
        if area < 4 or max(w, h) > 16 or max(w, h) > 1.7 * min(w, h) or area < 0.45 * w * h:
            continue
        x, y = centers[i]
        peak = bgr[max(0, int(y) - 2):int(y) + 3, max(0, int(x) - 2):int(x) + 3].reshape(-1, 3).max(axis=0)
        cv2.circle(hole, (int(x), int(y)), int(max(w, h) * 0.9 + 3), 255, -1)
        stars.append([round(x / N, 4), round(y / N, 4), int(max(w, h)), *(int(v) for v in peak[::-1])])
    # Étoiles à aigrettes, relevées à la main : x, y, rayon, longueur des aigrettes
    for x, y, r, spike in spiked:
        cv2.circle(hole, (x, y), r, 255, -1)
        for sx in (-1, 1) if spike else ():
            cv2.line(hole, (x - spike * sx, y - spike), (x + spike * sx, y + spike), 255, 7)
        stars.append([round(x / N, 4), round(y / N, 4), r * 2, 255, 190, 200])
    stars.sort(key=lambda s: -s[2] * sum(s[3:]))
    return cv2.inpaint(bgr, hole, 5, cv2.INPAINT_TELEA), stars[:160]


# Matière dense, contours grossiers (pixels, image en 1024) et profondeur (sommet, si la forme est penchée)
PILLARS = [
    (0.17, [(300, 228), (312, 208), (350, 186), (380, 165), (420, 150), (445, 148), (455, 172), (490, 190), (490, 232), (455, 262),
            (430, 245), (420, 285), (408, 310), (412, 335), (390, 370), (378, 410), (408, 408), (390, 440), (378, 470), (430, 462),
            (444, 500), (420, 540), (405, 575), (440, 585), (460, 615), (495, 645), (500, 900), (300, 915), (292, 830), (255, 800),
            (245, 680), (250, 640), (265, 570), (290, 530), (290, 380), (275, 350)]),
    (-0.2, [(485, 645), (500, 590), (520, 560), (535, 530), (520, 480), (545, 440), (560, 370), (600, 320), (625, 298), (645, 305),
            (655, 365), (635, 420), (622, 470), (623, 545), (625, 900), (470, 900)]),
    (0.09, [(612, 545), (660, 535), (695, 530), (700, 480), (722, 455), (750, 478), (742, 510), (725, 530), (722, 570), (740, 605),
            (760, 625), (755, 655), (735, 690), (715, 750), (695, 800), (740, 850), (735, 900), (600, 900)]),
]
CARINA = [
    (0.05, [(318, 490), (330, 475), (370, 460), (410, 455), (425, 435), (460, 415), (490, 405), (508, 412), (528, 440), (520, 460),
            (508, 485), (506, 505), (498, 530), (480, 570), (465, 608), (452, 600), (456, 560), (456, 535), (400, 520), (340, 530), (322, 510)]),
    (-0.08, [(548, 400), (580, 388), (600, 365), (635, 350), (650, 330), (658, 340), (622, 360), (620, 400), (610, 450), (613, 478),
             (590, 470), (560, 455), (560, 420)]),
    (-0.01, [(525, 470), (545, 455), (570, 478), (600, 490), (625, 525), (645, 530), (650, 515), (660, 520), (655, 545), (665, 565),
             (640, 560), (600, 545), (560, 510), (530, 490)]),
    (0.12, [(515, 670), (525, 662), (540, 690), (535, 712), (505, 730), (480, 750), (478, 742), (500, 715), (510, 690)]),
    (0.08, [(395, 875), (420, 850), (440, 820), (452, 815), (465, 850), (468, 870), (430, 885), (395, 890)]),
    (-0.12, [(796, 474), (804, 472), (811, 485), (808, 508), (796, 512)]),
]


def disc(k):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))


def solids(bgr, shapes, band, standing=False):
    """Formes rondes et opaques. `standing` : elles partent d'un socle commun et penchent en montant."""
    outlines = [cv2.fillPoly(np.zeros((N, N), np.uint8), [np.array(pts)], 1) for _, pts in shapes]
    rough = np.max(outlines, axis=0)
    # Le contour fait foi à une demi-bande près ; GrabCut suit le vrai bord à l'intérieur
    trimap = np.where(rough > 0, cv2.GC_PR_FGD, cv2.GC_PR_BGD).astype(np.uint8)
    trimap[cv2.erode(rough, disc(band)) > 0] = cv2.GC_FGD
    trimap[cv2.dilate(rough, disc(band)) == 0] = cv2.GC_BGD
    cv2.grabCut(bgr, trimap, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    mask = ((trimap == cv2.GC_FGD) | (trimap == cv2.GC_PR_FGD)).astype(np.uint8)
    mask = cv2.morphologyEx(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, disc(7)), cv2.MORPH_OPEN, disc(5))
    if standing:
        # Le bas sort du cadre : on le prolonge, le rendu l'estompe (sinon le socle finit en pointe)
        mask[880:] = mask[880] * (np.arange(N) > 240)
        for outline in outlines:
            outline[880:] = outline[880]

    y = np.mgrid[0:N, 0:N][0].astype(np.float32) / N
    rise = np.clip((0.64 - y) / 0.48, 0, 1) ** 0.9 if standing else 1
    half = np.zeros((N, N), np.float32)
    lean = np.zeros((N, N), np.float32)
    total = np.zeros((N, N), np.float32)
    for (depth, _), outline in zip(shapes, outlines):
        shape = mask * cv2.dilate(outline, disc(band))
        dist = cv2.distanceTransform(shape, cv2.DIST_L2, 5) / N
        # Rayon local : le plus grand cercle inscrit alentour, puis une section ronde
        radius = cv2.GaussianBlur(cv2.dilate(dist, disc(71)), (0, 0), 14)
        radius = np.clip(np.maximum(radius, dist), 1e-4, 0.13)
        d = np.minimum(dist, radius)
        half = np.maximum(half, np.sqrt(np.maximum(0, radius**2 - (radius - d) ** 2)))
        # Chaque point suit surtout la forme la plus proche
        near = np.exp(-cv2.distanceTransform(1 - outline, cv2.DIST_L2, 5) / 9) + 1e-9
        lean += depth * near
        total += near
    return half, cv2.GaussianBlur(lean / total, (0, 0), 5) * rise


def spread(image, keep, sigmas):
    """Remplit ce qui n'est pas gardé par une moyenne des pixels gardés, du plus proche au plus lointain."""
    keep = keep.astype(np.float32)
    out = np.zeros_like(image, np.float32)
    for sigma in reversed(sigmas):
        weight = cv2.GaussianBlur(keep, (0, 0), sigma)
        mean = cv2.GaussianBlur(image * keep[..., None], (0, 0), sigma) / np.maximum(weight, 1e-4)[..., None]
        out += (mean - out) * np.clip(weight * 4, 0, 1)[..., None]
    k = cv2.GaussianBlur(keep, (0, 0), 2)[..., None]
    return image * k * keep[..., None] + out * (1 - k * keep[..., None])


def light_of(bgr, sigma):
    return cv2.GaussianBlur(bgr, (0, 0), sigma).max(axis=2).astype(np.float32) / 255


def with_solids(clean, shapes, band, standing=False):
    """Matière opaque dans un gaz diffus. Ce que cache la matière est prolongé par les alentours."""
    half, axis = solids(clean, shapes, band, standing)
    solid = (half > 0).astype(np.uint8)
    inner = cv2.erode(solid, np.ones((3, 3), np.uint8))
    outer = 1 - cv2.dilate(solid, disc(13))
    matter = np.where(inner[..., None] > 0, clean, spread(clean, inner, (4, 12, 40)))
    gas = spread(clean, outer, (10, 30, 90))
    return matter, gas, half, axis, light_of(gas.astype(np.uint8), 5)


def orion(clean):
    """Cavité creusée dans le nuage : l'étoile centrale est au fond, les parois remontent vers nous."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    bowl = -0.2 + 1.5 * ((x - 0.477) ** 2 + (y - 0.454) ** 2)
    light = light_of(clean, 5)
    # Les crêtes brillantes dépassent, les baies sombres se creusent
    crest = light_of(clean, 14) - light_of(clean, 60)
    axis = np.clip(bowl, -0.2, 0.17) + 0.3 * crest
    return clean, clean, np.zeros((N, N), np.float32), axis, light


def crab(clean):
    """Coque de filaments autour d'un cœur bleu : la silhouette gonflée donne la profondeur."""
    glow = light_of(clean, 16)
    body = cv2.morphologyEx((glow > 0.13).astype(np.uint8), cv2.MORPH_OPEN, disc(61))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(body)
    body = (labels == 1 + np.argmax(stats[1:, 4])).astype(np.uint8)
    dist = cv2.distanceTransform(cv2.dilate(body, disc(25)), cv2.DIST_L2, 5) / N
    radius = 0.36
    d = np.minimum(dist, radius)
    half = cv2.GaussianBlur(np.sqrt(np.maximum(0, radius**2 - (radius - d) ** 2)), (0, 0), 10)
    soft = cv2.GaussianBlur((half > 0.05).astype(np.float32), (0, 0), 8)[..., None]
    # Cœur : ce qui reste quand on efface les filaments fins
    core = cv2.GaussianBlur(cv2.morphologyEx(clean, cv2.MORPH_OPEN, disc(31)), (0, 0), 14).astype(np.float32)
    core *= np.clip(core[..., :1] / np.maximum(core[..., 2:], 1) - 0.4, 0, 1)
    threads = np.clip(clean.astype(np.float32) - core * 0.8, 0, 255) * soft
    return threads, core * soft, half * DEPTH / 0.4, np.zeros((N, N), np.float32), light_of(clean, 5) * soft[..., 0]


NEBULAE = {
    "pillars": (lambda c: with_solids(c, PILLARS, 25, True), [(431, 412, 24, 82), (428, 353, 13, 0)]),
    "carina": (lambda c: with_solids(c, CARINA, 11),
               [(340, 437, 13, 24), (667, 455, 12, 20), (386, 671, 24, 60), (638, 715, 21, 42), (448, 768, 14, 0), (495, 333, 11, 0)]),
    "orion": (orion, [(661, 740, 16, 0)]),
    "crab": (crab, []),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (split, spiked) in NEBULAE.items():
    bgr = cv2.resize(cv2.imread(f"img/gen/{name}.webp"), (N, N), interpolation=cv2.INTER_AREA)
    clean, stars = split_stars(bgr, spiked)
    matter, gas, half, axis, light = split(clean)
    relief = np.dstack([np.clip(light * 1.4, 0, 1), np.clip(axis / 0.6 + 0.5, 0, 1), np.clip(half / DEPTH, 0, 1)])
    relief = cv2.resize((relief * 255).astype(np.uint8), (RELIEF, RELIEF), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{name}-relief.webp"), relief, [cv2.IMWRITE_WEBP_QUALITY, 101])  # sans perte
    cv2.imwrite(str(OUT / f"{name}-matter.webp"), matter.astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
    # Le gaz est flou derrière la matière ; celui d'Orion est toute l'image (matter suffit)
    side = {"pillars": 256, "crab": 256, "carina": 1024, "orion": 64}[name]
    small = cv2.resize(gas, (side, side), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{name}-gas.webp"), small.astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
    (OUT / f"{name}-stars.json").write_text(json.dumps(stars, separators=(",", ":")) + "\n")
    print(name, len(stars), "étoiles")
