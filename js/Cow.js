/**
 * La vache normande : corps modelé d'un seul tenant (formes arrondies fondues
 * entre elles), robe bringée et blonde sur fond blanc, et les « lunettes ».
 */
import * as THREE from "three";
import { pause } from "./Souffle.js";

const CELL = 0.055;
const NECK = new THREE.Vector3(1.55, 2.7, 0);
const col = (hex) => new THREE.Color(hex);
const WHITE = col(0xf4efe4), BLOND = col(0xb4733a), BROWN = col(0x6d4023), DARK = col(0x24160e),
  PINK = col(0xdfa096), MUZZLE_DARK = col(0x6a4a45);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

// --- Bruit 3D ---
const hash = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (v) => v * v * (3 - 2 * v);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const at = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => noise(x, y, z) * 0.62 + noise(x * 2.3, y * 2.3, z * 2.3) * 0.26 + noise(x * 5.1, y * 5.1, z * 5.1) * 0.12;

// --- Formes (distances signées) ---
const ball = (c, r) => (x, y, z) => {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
  const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  return k1 ? k0 * (k0 - 1) / k1 : -Math.min(...r);
};
const limb = (a, b, ra, rb) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  return (x, y, z) => {
    const h = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / len, 0, 1);
    return Math.hypot(x - a[0] - d[0] * h, y - a[1] - d[1] * h, z - a[2] - d[2] * h) - lerp(ra, rb, h);
  };
};
/** Union adoucie : [forme, rayon du raccord] */
const blend = (parts) => (x, y, z) => {
  let d = 1e3;
  for (const [f, k] of parts) {
    const e = f(x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - h * h * k * 0.25;
  }
  return d;
};

/** Maillage d'une distance signée (« surface nets »). Un arrêt possible à chaque tranche (yield). */
function* mesh(sdf, min, max) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / CELL) + 1);
  const sx = n[0], sxy = n[0] * n[1];
  const val = new Float32Array(sxy * n[2]);
  for (let k = 0, i0 = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++, i0++)
        val[i0] = sdf(min[0] + i * CELL, min[1] + j * CELL, min[2] + k * CELL);
    yield;
  }

  const ids = new Int32Array(val.length).fill(-1);
  const pos = [], index = [];
  const off = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        const c = i + j * sx + k * sxy;
        let sx0 = 0, sy0 = 0, sz0 = 0, count = 0;
        for (const [a, b] of edges) {
          const va = val[c + off[a]], vb = val[c + off[b]];
          if ((va < 0) === (vb < 0)) continue;
          const f = va / (va - vb);
          sx0 += (a & 1) + ((b & 1) - (a & 1)) * f;
          sy0 += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * f;
          sz0 += (a >> 2) + ((b >> 2) - (a >> 2)) * f;
          count++;
        }
        if (!count) continue;
        const x = min[0] + (i + sx0 / count) * CELL;
        const y = min[1] + (j + sy0 / count) * CELL;
        const z = min[2] + (k + sz0 / count) * CELL;
        ids[c] = pos.length / 3;
        pos.push(x, y, z);
      }

  yield;

  const step = [1, sx, sxy];
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const c = i + j * sx + k * sxy;
        for (let a = 0; a < 3; a++) {
          const inside = val[c] < 0;
          if (inside === (val[c + step[a]] < 0)) continue;
          const u = step[(a + 1) % 3], v = step[(a + 2) % 3];
          const q = [ids[c - u - v], ids[c - v], ids[c], ids[c - u]];
          if (!inside) q.reverse();
          index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  yield;
  geo.computeVertexNormals();
  return geo;
}

/** La même forme, avec sa robe : seules les couleurs changent d'une vache à l'autre. */
function* painted(shape, paint) {
  const { position } = shape.attributes;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const color = paint(position.getX(i), position.getY(i), position.getZ(i));
    colors.set([color.r, color.g, color.b], i * 3);
    if (i % 1000 === 999) yield;
  }
  const geo = new THREE.BufferGeometry();
  Object.entries(shape.attributes).forEach(([name, attribute]) => geo.setAttribute(name, attribute));
  geo.setIndex(shape.index);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

// --- Robes ---
/** seuil : plus il est bas, plus la vache est tachée ; blond : part de poil blond */
const COATS = [
  { seed: 3.1, seuil: 0.5, blond: 0.35 },
  { seed: 11.7, seuil: 0.44, blond: 0.6 },
  { seed: 27.4, seuil: 0.58, blond: 0.15 },
];

function coat(c, x, y, z) {
  const s = c.seed;
  const out = new THREE.Color().copy(WHITE);
  // Grandes taches aux bords déchiquetés ; le ventre et le bas des pattes restent clairs
  const low = smoothstep(2.1 - y, 0, 0.9) * 0.2;
  const patch = fbm(x * 0.95 + s, y * 1.05 + s * 2, z * 0.95 + s * 3) - low;
  const inside = smoothstep(patch, c.seuil - 0.028, c.seuil + 0.028);
  if (inside > 0) {
    const tone = smoothstep(noise(x * 0.8 - s, y * 0.8, z * 0.8), 0.3, 0.7);
    const fur = new THREE.Color().copy(BLOND).lerp(BROWN, smoothstep(tone, c.blond - 0.2, c.blond + 0.2));
    // Bringures : rayures sombres irrégulières, plutôt verticales
    const stripe = noise(x * 8 + noise(x * 2, y * 2, z * 2) * 3, y * 1.6, z * 8);
    fur.lerp(DARK, smoothstep(stripe, 0.48, 0.72) * 0.85);
    out.lerp(fur, inside);
  }
  // Mouchetures
  out.lerp(BROWN, smoothstep(noise(x * 9 + s, y * 9, z * 9), 0.78, 0.86) * (1 - inside) * 0.55);
  return out.multiplyScalar(0.93 + noise(x * 22, y * 9, z * 22) * 0.12);
}

const EYE = [1.36, 0.6, 0.35];

function bodyShape() {
  const legs = [];
  for (const z of [-0.52, 0.52]) {
    legs.push(
      [limb([1.2, 2.3, z], [1.3, 1.05, z], 0.4, 0.19), 0.3],
      [limb([1.3, 1.05, z], [1.32, 0.2, z], 0.18, 0.15), 0.08],
      [ball([1.31, 1.05, z], [0.21, 0.2, 0.2]), 0.1],
      [limb([-1.3, 2.5, z * 1.05], [-1.64, 1.2, z], 0.55, 0.22), 0.3],
      [limb([-1.64, 1.2, z], [-1.46, 0.2, z], 0.2, 0.15), 0.1]);
  }
  return blend([
    [ball([0, 2.5, 0], [1.75, 0.98, 0.9]), 0.1],
    [ball([-0.25, 2.25, 0], [1.3, 0.9, 1.0]), 0.5],
    [ball([1.15, 2.45, 0], [0.85, 1.0, 0.76]), 0.5],
    [ball([-1.35, 2.75, 0], [0.82, 0.74, 0.86]), 0.45],
    [limb([-1.7, 3.2, 0], [1.1, 3.22, 0], 0.22, 0.26), 0.45],
    [limb([1.65, 2.3, 0], [1.85, 1.85, 0], 0.3, 0.12), 0.45],
    ...legs,
  ]);
}

function headShape() {
  return blend([
    [limb([-0.3, -0.15, 0], [0.95, 0.42, 0], 0.4, 0.36), 0.1],
    [limb([0.1, -0.45, 0], [1.05, 0.05, 0], 0.26, 0.16), 0.35],
    [ball([1.2, 0.47, 0], [0.46, 0.45, 0.47]), 0.25],
    [limb([1.28, 0.5, 0], [1.78, -0.1, 0], 0.36, 0.27), 0.18],
    [ball([1.88, -0.2, 0], [0.31, 0.28, 0.37]), 0.14],
  ]);
}

function paintHead(c, x, y, z) {
  const hx = x + NECK.x, hy = y + NECK.y;
  const out = coat(c, hx, hy, z);
  // Tête blanche : la robe s'efface vers le front
  out.lerp(WHITE, smoothstep(x, 0.55, 0.9));
  // Les lunettes, la marque de la Normande
  const d = Math.hypot((x - EYE[0]) * 0.85, y - EYE[1] + 0.03, Math.abs(z) - EYE[2]) + (noise(x * 9, y * 9, z * 9) - 0.5) * 0.16;
  out.lerp(new THREE.Color().copy(BROWN).lerp(DARK, noise(x * 14, y * 5, z * 14)), 1 - smoothstep(d, 0.2, 0.29));
  // Mufle rose tacheté
  const m = smoothstep((x - 1.88) * 0.64 - (y + 0.2) * 0.77 + (noise(x * 7, y * 7, z * 7) - 0.5) * 0.08, -0.09, -0.04);
  if (m > 0) {
    const pink = new THREE.Color().copy(PINK).lerp(MUZZLE_DARK, smoothstep(noise(x * 11 + c.seed, y * 11, z * 11), 0.56, 0.68));
    out.lerp(pink, m);
  }
  return out;
}

let shapes = null;
const geometries = new Map();
function* modelling(i) {
  if (geometries.has(i)) return;
  shapes ||= {
    body: yield* mesh(bodyShape(), [-2.5, 0.05, -1.25], [2.45, 3.75, 1.25]),
    head: yield* mesh(headShape(), [-0.9, -0.95, -0.75], [2.35, 1.1, 0.75]),
  };
  const c = COATS[i];
  geometries.set(i, {
    body: yield* painted(shapes.body, (x, y, z) => coat(c, x, y, z)),
    head: yield* painted(shapes.head, (x, y, z) => paintHead(c, x, y, z)),
  });
}

function geometry(i) {
  if (!geometries.has(i)) for (const _ of modelling(i)); // pas préparée : d'une traite
  return geometries.get(i);
}

/** Modèle les vaches par petites étapes, pour ne pas figer la page. */
export async function prepareCows(coats = [0, 1, 2]) {
  let since = performance.now();
  for (const i of coats) {
    for (const _ of modelling(i)) {
      if (performance.now() - since < 10) continue;
      await pause();
      since = performance.now();
    }
  }
}

let shared;
function materials() {
  const std = (color, roughness, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  return shared ||= {
    skin: std(0xffffff, 0.82, { vertexColors: true }),
    hoof: std(0x2b2320, 0.45),
    pink: std(0xe0a49a, 0.65),
    horn: std(0xe6d9b8, 0.4),
    tip: std(0x3a2c20, 0.4),
    eye: std(0x120a06, 0.08),
    lid: std(0x3a2318, 0.8),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    hair: std(0x3a2416, 0.95),
    coat: std(0xf0e9dc, 0.9),
  };
}

/** Tube qui s'affine le long d'une courbe (cornes, queue). */
function tube(points, r0, r1, material, parent) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 16, 1, 10);
  const p = geo.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= 16; i++) {
    curve.getPointAt(i / 16, c);
    for (let j = 0; j <= 10; j++) {
      const id = i * 11 + j;
      v.fromBufferAttribute(p, id).sub(c).multiplyScalar(lerp(r0, r1, i / 16)).add(c);
      p.setXYZ(id, v.x, v.y, v.z);
    }
  }
  const m = new THREE.Mesh(geo, material);
  parent.add(m);
  return m;
}

/** spotted : false donne la vache la plus claire ; variant choisit la robe. */
export function buildCow(spotted = true, variant = 0) {
  const mats = materials();
  const geo = geometry(spotted ? variant % 2 : 2);
  const cow = new THREE.Group();
  const add = (g, mat, x, y, z, parent = cow, scale = [1, 1, 1]) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.scale.set(...scale);
    parent.add(m);
    return m;
  };
  const sphere = new THREE.SphereGeometry(1, 18, 14);
  const hoof = new THREE.CylinderGeometry(0.16, 0.21, 0.24, 16);

  add(geo.body, mats.skin, 0, 0, 0);
  for (const z of [-0.52, 0.52]) {
    add(hoof, mats.hoof, 1.34, 0.12, z);
    add(hoof, mats.hoof, -1.44, 0.12, z);
  }
  // Pis et trayons
  add(sphere, mats.pink, -0.72, 1.52, 0, cow, [0.55, 0.36, 0.46]);
  for (const x of [-0.93, -0.5]) for (const z of [-0.2, 0.2])
    tube([[x, 1.3, z], [x, 1.02, z * 1.12]], 0.085, 0.055, mats.pink, cow);
  // Queue et toupet
  tube([[-1.95, 3.15, 0], [-2.3, 2.8, 0], [-2.33, 1.9, 0.05], [-2.28, 1.25, 0.08]], 0.13, 0.055, mats.coat, cow);
  add(sphere, mats.hair, -2.28, 0.98, 0.09, cow, [0.15, 0.38, 0.15]);

  const head = new THREE.Group();
  head.position.copy(NECK);
  add(geo.head, mats.skin, 0, 0, 0, head);
  for (const s of [-1, 1]) {
    // Oreilles en feuille, à l'horizontale
    const ear = new THREE.Group();
    ear.position.set(1.02, 0.66, s * 0.4);
    ear.rotation.set(s * -0.12, s * 0.3, 0);
    add(sphere, mats.lid, 0, 0, s * 0.3, ear, [0.17, 0.09, 0.36]);
    add(sphere, mats.pink, 0.07, 0.005, s * 0.32, ear, [0.12, 0.075, 0.27]);
    head.add(ear);
    // Cornes courtes recourbées vers l'avant
    const horn = [[1.13, 0.82, s * 0.24], [1.13, 1.04, s * 0.48], [1.25, 1.19, s * 0.56], [1.42, 1.25, s * 0.52]];
    tube(horn.slice(0, 3), 0.095, 0.055, mats.horn, head);
    tube(horn.slice(2), 0.055, 0.008, mats.tip, head);
    // Yeux, reflet et paupière
    add(sphere, mats.eye, EYE[0] + 0.05, EYE[1], s * (EYE[2] + 0.04), head, [0.105, 0.095, 0.085]);
    add(sphere, mats.glint, EYE[0] + 0.11, EYE[1] + 0.035, s * (EYE[2] + 0.11), head, [0.022, 0.022, 0.022]);
    tube([[EYE[0] - 0.09, EYE[1] + 0.05, s * 0.4], [EYE[0] + 0.05, EYE[1] + 0.12, s * 0.45], [EYE[0] + 0.18, EYE[1] + 0.05, s * 0.39]],
      0.035, 0.02, mats.lid, head);
    // Naseaux
    add(sphere, mats.tip, 2.135, -0.13, s * 0.17, head, [0.045, 0.085, 0.065]).rotation.x = s * -0.5;
  }
  // Toupet entre les cornes
  for (const [x, y, z] of [[1.22, 0.9, 0], [1.3, 0.88, 0.09], [1.3, 0.88, -0.09]])
    add(sphere, mats.coat, x, y, z, head, [0.14, 0.09, 0.11]);
  // Bouche
  tube([[1.86, -0.37, -0.29], [2.06, -0.38, 0], [1.86, -0.37, 0.29]], 0.016, 0.016, mats.tip, head);
  cow.add(head);
  cow.userData.head = head;
  return cow;
}
