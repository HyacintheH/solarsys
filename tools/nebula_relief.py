#!/usr/bin/env python3
"""Prépare les nébuleuses en volume (js/NebulaVolume.js) à partir de leur image de img/gen/.

Pour chaque nébuleuse : `<nom>-matter.webp` (couleurs de la matière dense, prolongées au-delà de
son contour), `<nom>-gas.webp` (gaz diffus seul), `<nom>-relief.webp` (R : demi-épaisseur de la matière dense, V : profondeur de son axe, B : densité du gaz)
et `<nom>-stars.json` (étoiles retirées : x, y, taille, r, v, b).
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


def split_stars(bgr):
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
    # Les deux étoiles à aigrettes
    for x, y, r, spike in ((431, 412, 24, 82), (428, 353, 13, 0)):
        cv2.circle(hole, (x, y), r, 255, -1)
        for sx in (-1, 1) if spike else ():
            cv2.line(hole, (x - spike * sx, y - spike), (x + spike * sx, y + spike), 255, 7)
        stars.append([round(x / N, 4), round(y / N, 4), r * 2, 255, 190, 200])
    stars.sort(key=lambda s: -s[2] * sum(s[3:]))
    return cv2.inpaint(bgr, hole, 5, cv2.INPAINT_TELEA), stars[:160]


# Contours grossiers des colonnes (pixels, image en 1024), penchant en profondeur de leur sommet
COLUMNS = [
    (0.17, [(300, 228), (312, 208), (350, 186), (380, 165), (420, 150), (445, 148), (455, 172), (490, 190), (490, 232), (455, 262),
            (430, 245), (420, 285), (408, 310), (412, 335), (390, 370), (378, 410), (408, 408), (390, 440), (378, 470), (430, 462),
            (444, 500), (420, 540), (405, 575), (440, 585), (460, 615), (495, 645), (500, 900), (300, 915), (292, 830), (255, 800),
            (245, 680), (250, 640), (265, 570), (290, 530), (290, 380), (275, 350)]),
    (-0.2, [(485, 645), (500, 590), (520, 560), (535, 530), (520, 480), (545, 440), (560, 370), (600, 320), (625, 298), (645, 305),
            (655, 365), (635, 420), (622, 470), (623, 545), (625, 900), (470, 900)]),
    (0.09, [(612, 545), (660, 535), (695, 530), (700, 480), (722, 455), (750, 478), (742, 510), (725, 530), (722, 570), (740, 605),
            (760, 625), (755, 655), (735, 690), (715, 750), (695, 800), (740, 850), (735, 900), (600, 900)]),
]


def pillars(bgr):
    """Trois colonnes rondes et opaques qui partent d'un même socle, chacune penchée à sa façon."""
    disc = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    outlines = [cv2.fillPoly(np.zeros((N, N), np.uint8), [np.array(pts)], 1) for _, pts in COLUMNS]
    rough = np.max(outlines, axis=0)
    # Le contour fait foi à 12 pixels près ; GrabCut suit le vrai bord dans cette bande
    trimap = np.where(rough > 0, cv2.GC_PR_FGD, cv2.GC_PR_BGD).astype(np.uint8)
    trimap[cv2.erode(rough, disc(25)) > 0] = cv2.GC_FGD
    trimap[cv2.dilate(rough, disc(25)) == 0] = cv2.GC_BGD
    cv2.grabCut(bgr, trimap, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    mask = ((trimap == cv2.GC_FGD) | (trimap == cv2.GC_PR_FGD)).astype(np.uint8)
    mask = cv2.morphologyEx(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, disc(7)), cv2.MORPH_OPEN, disc(5))

    # Le bas sort du cadre : on le prolonge, le rendu l'estompe (sinon le socle finit en pointe)
    foot = mask[880] * (np.arange(N) > 240)
    mask[880:] = foot
    for outline in outlines:
        outline[880:] = outline[880]

    y = np.mgrid[0:N, 0:N][0].astype(np.float32) / N
    rise = np.clip((0.64 - y) / 0.48, 0, 1) ** 0.9
    half = np.zeros((N, N), np.float32)
    lean = np.zeros((N, N), np.float32)
    total = np.zeros((N, N), np.float32)
    for (tip, _), outline in zip(COLUMNS, outlines):
        column = mask * cv2.dilate(outline, disc(25))
        dist = cv2.distanceTransform(column, cv2.DIST_L2, 5) / N
        # Rayon local : le plus grand cercle inscrit alentour, puis une section ronde
        radius = cv2.GaussianBlur(cv2.dilate(dist, disc(71)), (0, 0), 14)
        radius = np.clip(np.maximum(radius, dist), 1e-4, 0.13)
        d = np.minimum(dist, radius)
        half = np.maximum(half, np.sqrt(np.maximum(0, radius**2 - (radius - d) ** 2)))
        # Chaque point suit surtout la colonne la plus proche
        near = np.exp(-cv2.distanceTransform(1 - outline, cv2.DIST_L2, 5) / 9) + 1e-9
        lean += tip * near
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


SHAPES = {"pillars": pillars}

OUT.mkdir(parents=True, exist_ok=True)
for name, shape in SHAPES.items():
    bgr = cv2.resize(cv2.imread(f"img/gen/{name}.webp"), (N, N), interpolation=cv2.INTER_AREA)
    clean, stars = split_stars(bgr)
    half, axis = shape(clean)
    # Ce que cachent les colonnes est inconnu : chaque couche est prolongée par ses propres alentours
    solid = (half > 0).astype(np.uint8)
    inner = cv2.erode(solid, np.ones((3, 3), np.uint8))
    outer = 1 - cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    matter = np.where(inner[..., None] > 0, clean, spread(clean, inner, (4, 12, 40)))
    veil = spread(clean, outer, (10, 30, 90))
    # Sous le socle il n'y a que du noir : le gaz s'y éteint
    gas = cv2.GaussianBlur(veil.max(axis=2), (0, 0), 5) / 255

    relief = np.dstack([np.clip(gas * 1.4, 0, 1), np.clip(axis / 0.6 + 0.5, 0, 1), np.clip(half / DEPTH, 0, 1)])
    relief = cv2.resize((relief * 255).astype(np.uint8), (RELIEF, RELIEF), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{name}-relief.webp"), relief, [cv2.IMWRITE_WEBP_QUALITY, 101])  # sans perte
    cv2.imwrite(str(OUT / f"{name}-matter.webp"), matter.astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
    small = cv2.resize(veil, (256, 256), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{name}-gas.webp"), small.astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])
    (OUT / f"{name}-stars.json").write_text(json.dumps(stars, separators=(",", ":")) + "\n")
    print(name, len(stars), "étoiles")
