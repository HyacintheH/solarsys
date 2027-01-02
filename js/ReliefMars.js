/**
 * Le sol de Mars, en mètres : les vraies altitudes de la NASA (MOLA, un point tous les 3,7 km), et entre
 * deux points un relief inventé (ravines, strates, cratères, dunes) qui suit la vraie pente.
 * Aucune dépendance : ce fichier sert au fil principal (pilotage) et aux ouvriers (js/TuileMars.js).
 *
 * Repère : centre de Mars, y vers le pôle Nord, x vers 0° E, -z vers 90° E.
 * Le globe est un cube gonflé : six faces, coordonnées a et b de -1 à 1.
 */
export const RAYON = 3389500;
const Q = Math.PI / 4;
export const DEMI_FACE = RAYON * Q; // longueur au sol d'une demi-face, en mètres
export const NIVEAU_MAX = 14;
export const CASES = 48; // mailles par côté de tuile ; les normales sont deux fois plus fines
export const PAS_FIN = (2 * DEMI_FACE) / 2 ** NIVEAU_MAX / CASES / 2;

// Normale, droite, haut : droite × haut = normale
export const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 1, 0], [0, 0, -1], [-1, 0, 0]],
  [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
];

export function versDirection(face, a, b, out) {
  const [n, u, v] = FACES[face];
  const s = Math.tan(a * Q);
  const t = Math.tan(b * Q);
  const k = 1 / Math.sqrt(1 + s * s + t * t);
  out[0] = (n[0] + s * u[0] + t * v[0]) * k;
  out[1] = (n[1] + s * u[1] + t * v[1]) * k;
  out[2] = (n[2] + s * u[2] + t * v[2]) * k;
  return out;
}

/** Direction (unitaire) → { face, a, b }. */
export function versFace(x, y, z) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  const face = ax >= ay && ax >= az ? (x > 0 ? 0 : 2) : ay >= az ? (y > 0 ? 4 : 5) : z < 0 ? 1 : 3;
  const [n, u, v] = FACES[face];
  const d = x * n[0] + y * n[1] + z * n[2];
  return {
    face,
    a: Math.atan((x * u[0] + y * u[1] + z * u[2]) / d) / Q,
    b: Math.atan((x * v[0] + y * v[1] + z * v[2]) / d) / Q,
  };
}

/** Latitude et longitude est, en degrés → direction. */
export function versPoint(lat, lon, out = [0, 0, 0]) {
  const p = (lat * Math.PI) / 180;
  const l = (lon * Math.PI) / 180;
  out[0] = Math.cos(p) * Math.cos(l);
  out[1] = Math.sin(p);
  out[2] = -Math.cos(p) * Math.sin(l);
  return out;
}

export const latitude = (d) => (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI;
export const longitude = (d) => ((Math.atan2(-d[2], d[0]) * 180) / Math.PI + 360) % 360;

const lisse = (x, a, b) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// --- Hasard reproductible ---
const COS = new Float64Array(256);
const SIN = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  COS[i] = Math.cos((i / 256) * 2 * Math.PI);
  SIN[i] = Math.sin((i / 256) * 2 * Math.PI);
}
export function hasard(x, y, graine) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(graine, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 16)) >>> 0;
}

// Bruit de gradient et ses dérivées, dans les variables ci-dessous (pas d'allocation)
let nv = 0, nx = 0, ny = 0;
function bruit(x, y, graine) {
  const i = Math.floor(x), j = Math.floor(y);
  const f = x - i, g = y - j;
  const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  const du = 30 * f * f * (f * (f - 2) + 1), dv = 30 * g * g * (g * (g - 2) + 1);
  const a = hasard(i, j, graine) & 255, b = hasard(i + 1, j, graine) & 255;
  const c = hasard(i, j + 1, graine) & 255, d = hasard(i + 1, j + 1, graine) & 255;
  const va = COS[a] * f + SIN[a] * g, vb = COS[b] * (f - 1) + SIN[b] * g;
  const vc = COS[c] * f + SIN[c] * (g - 1), vd = COS[d] * (f - 1) + SIN[d] * (g - 1);
  const k = va - vb - vc + vd;
  nv = va + u * (vb - va) + v * (vc - va) + u * v * k;
  nx = COS[a] + u * (COS[b] - COS[a]) + v * (COS[c] - COS[a]) + u * v * (COS[a] - COS[b] - COS[c] + COS[d]) + du * (v * k + vb - va);
  ny = SIN[a] + u * (SIN[b] - SIN[a]) + v * (SIN[c] - SIN[a]) + u * v * (SIN[a] - SIN[b] - SIN[c] + SIN[d]) + dv * (u * k + vc - va);
}

// Ravines : des sillons orientés dans le sens de la pente, mélangés de case en case
function ravines(x, y, gx, gy, graine) {
  const s = Math.hypot(gx, gy) || 1;
  const cx = -gy / s, cy = gx / s; // en travers de la pente
  const i = Math.floor(x), j = Math.floor(y);
  let sum = 0, weight = 0, dx = 0, dy = 0;
  for (let q = -1; q <= 1; q++) {
    for (let p = -1; p <= 1; p++) {
      const h = hasard(i + p, j + q, graine);
      const ex = x - (i + p + (h & 255) / 255), ey = y - (j + q + ((h >>> 8) & 255) / 255);
      const r2 = ex * ex + ey * ey;
      if (r2 >= 2.2) continue;
      const w = Math.exp(-r2 * 2.6) * (1 - r2 / 2.2);
      const phase = (ex * cx + ey * cy) * 6.2831853 + ((h >>> 16) & 255) * 0.0246;
      const c = Math.cos(phase);
      sum += w * c;
      const sn = Math.sin(phase) * 6.2831853 * w;
      dx -= sn * cx;
      dy -= sn * cy;
      weight += w;
    }
  }
  nv = sum / weight;
  nx = dx / weight;
  ny = dy / weight;
}

const CRATERES = [[9000, 0.3], [3000, 0.34], [1000, 0.4], [330, 0.42], [110, 0.4]];

/** Où le sol reste lisse, pour y poser un robot : { face, x, y }. */
let places = [];
export function poser(points) {
  places = points.map(([lat, lon]) => {
    const d = versPoint(lat, lon);
    const { face, a, b } = versFace(...d);
    return { face, x: a * DEMI_FACE, y: b * DEMI_FACE };
  });
}

export class Relief {
  constructor(largeur, hauteur, points) {
    this.w = largeur;
    this.h = hauteur;
    this.points = points; // Int16Array, altitudes en pas de `unite` mètres
    this.unite = 20;
    this.wx = new Float64Array(8);
    this.wy = new Float64Array(8);
    this.hauteur = 0; // résultats de sol() et detail()
    this.parent = 0;
    this.gx = 0;
    this.gy = 0;
  }

  /** Altitude réelle (interpolée) dans cette direction ; `G` reçoit la pente, par radian. */
  sol(x, y, z, G) {
    const { w, h, points, wx, wy } = this;
    const lat = Math.asin(y < -1 ? -1 : y > 1 ? 1 : y);
    let lon = Math.atan2(-z, x);
    if (lon < 0) lon += 2 * Math.PI;
    const kx = w / (2 * Math.PI);
    const px = lon * kx - 0.5;
    const py = (0.5 - lat / Math.PI) * h - 0.5;
    const i = Math.floor(px), j = Math.floor(py);
    poids(px - i, wx);
    poids(py - j, wy);
    let v = 0, du = 0, dv = 0;
    for (let q = 0; q < 4; q++) {
      const row = Math.max(0, Math.min(h - 1, j + q - 1)) * w;
      let line = 0, slope = 0;
      for (let p = 0; p < 4; p++) {
        const value = points[row + ((i + p - 1 + w) % w)];
        line += value * wx[p];
        slope += value * wx[p + 4];
      }
      v += line * wy[q];
      du += slope * wy[q];
      dv += line * wy[q + 4];
    }
    if (G) {
      const c = Math.max(0.02, Math.cos(lat));
      const east = (du * this.unite * kx) / c;
      const north = -dv * this.unite * (h / Math.PI);
      const cl = Math.cos(lon), sl = Math.sin(lon);
      G[0] = -east * sl - north * y * cl;
      G[1] = north * c;
      G[2] = -east * cl + north * y * sl;
    }
    return v * this.unite;
  }

  /**
   * Relief complet en (face, a, b), pour un maillage de `pas` mètres : les formes plus petites que
   * deux pas sont omises. Remplit `hauteur`, et `parent` : la même, vue par la tuile deux fois plus large.
   */
  detail(face, a, b, d, pas, G) {
    const base = this.sol(d[0], d[1], d[2], G);
    this.hauteur = this.parent = base;
    if (pas > 2500) return base;
    const X = a * DEMI_FACE, Y = b * DEMI_FACE;
    // Le détail s'efface sur les arêtes du cube, où les coordonnées changent
    const edge = lisse(DEMI_FACE - Math.max(Math.abs(X), Math.abs(Y)), 0, 9000);
    if (!edge) return base;
    const [, U, V] = FACES[face];
    const s = Math.tan(a * Q), t = Math.tan(b * Q);
    const k = 1 / (Math.sqrt(1 + s * s + t * t) * RAYON);
    const bx = (G[0] * U[0] + G[1] * U[1] + G[2] * U[2]) * (1 + s * s) * k;
    const by = (G[0] * V[0] + G[1] * V[1] + G[2] * V[2]) * (1 + t * t) * k;
    let gx = bx, gy = by;
    const slope = Math.hypot(bx, by);
    const steep = lisse(slope, 0.05, 0.36);
    let calm = 1;
    for (const p of places) {
      if (p.face !== face) continue;
      const r = Math.hypot(X - p.x, Y - p.y);
      if (r < 260) calm = Math.min(calm, lisse(r, 22, 260));
    }
    let h = 0, hp = 0;
    const add = (value, size, fine) => {
      const w = lisse(size / pas, 2, 4);
      if (!w) return 0;
      const q = fine ? calm : 1;
      h += value * w * q;
      hp += value * lisse(size / pas, 4, 8) * q;
      return w * q;
    };

    // Ondulations, plus fortes sur les pentes et dans les régions accidentées
    bruit(X / 41000 + 7.3, Y / 41000 - 2.1, 5);
    const rough = lisse(nv, -0.25, 0.4);
    let size = 5200;
    for (let o = 0; o < 11 && size > pas * 2; o++, size *= 0.5) {
      bruit(X / size, Y / size, 11 + o);
      const amp = size * (0.009 + 0.018 * rough + 0.05 * steep * (size > 900 ? 1 : 0.4 + 0.6 * (size / 900))) * (size < 90 ? 0.7 : 1);
      const w = add(nv * amp, size, size < 700);
      if (size > 1000) { // seules les grandes formes orientent les ravines, sinon elles se hérissent
        gx += (nx * amp * w) / size;
        gy += (ny * amp * w) / size;
      }
    }

    // Ravines et éperons des falaises
    if (steep > 0.01) {
      size = 3400;
      for (let o = 0; o < 7 && size > pas * 2; o++, size *= 0.52) {
        ravines(X / size, Y / size, gx, gy, 41 + o);
        const amp = size * 0.085 * steep * (size > 900 ? 1 : 0.35 + 0.65 * (size / 900));
        const w = add((nv - 0.25) * amp, size, size < 700);
        if (size > 1500) {
          gx += (nx * amp * w * 0.3) / size;
          gy += (ny * amp * w * 0.3) / size;
        }
      }
      // Strates : des bancs durs qui dépassent en marches
      const total = Math.max(0.12, Math.hypot(gx, gy));
      for (const P of [420, 150, 52]) {
        const phase = ((base + h) / P + nvStrate(X, Y)) * 6.2831853;
        add(-Math.sin(phase) * P * 0.085 * steep, (P / total) * 0.55, true);
      }
    }

    // Cratères, surtout en plaine
    const flat = 1 - steep;
    if (flat > 0.02) {
      for (let o = 0; o < CRATERES.length; o++) {
        const [cell, chance] = CRATERES[o];
        if (cell * 0.5 < pas * 2) break;
        const x = X / cell, y = Y / cell;
        const i = Math.floor(x), j = Math.floor(y);
        for (let q = -1; q <= 1; q++) {
          for (let p = -1; p <= 1; p++) {
            const n = hasard(i + p, j + q, 71 + o);
            const here = lisse(chance * (0.35 + 0.65 * rough) - (n & 1023) / 1023, 0, 0.1); // pas de bord net
            if (!here) continue;
            const r = (0.1 + 0.26 * (((n >>> 10) & 255) / 255) ** 2) * cell;
            const ex = X - (i + p + 0.3 + 0.4 * (((n >>> 18) & 63) / 63)) * cell;
            const ey = Y - (j + q + 0.3 + 0.4 * (((n >>> 24) & 63) / 63)) * cell;
            const d2 = (ex * ex + ey * ey) / (r * r);
            if (d2 > 4.5) continue;
            // Bord irrégulier, fond plat dans les plus usés
            const turn = Math.atan2(ey, ex), skew = ((n >>> 4) & 63) * 0.1;
            const u = Math.sqrt(d2) * (1 + 0.05 * Math.sin(turn * 3 + skew) + 0.035 * Math.sin(turn * 7 - skew) + 0.02 * Math.sin(turn * 13 + skew * 2));
            const worn = 0.35 + 0.65 * (((n >>> 5) & 31) / 31);
            const floor = -0.1 - 0.16 * worn;
            const deep = (u * u - 1) * 0.34 + 0.06;
            const bowl = u < 1 ? (deep > floor + 0.05 ? deep : floor + 0.05 * Math.exp((deep - floor - 0.05) / 0.05)) : 0.06 * Math.exp(-(u - 1) * 3.4) * lisse(4.5 - d2, 0, 2);
            add(bowl * r * worn * flat * here, r * 1.3, cell < 1500);
          }
        }
      }
      // Champs de dunes, dans les creux plats
      if (pas < 90) {
        bruit(X / 15000 + 3.7, Y / 15000, 91);
        const field = lisse(nv, 0.12, 0.34) * lisse(0.09 - slope, 0, 0.05);
        if (field > 0) {
          bruit(X / 900, Y / 900, 92);
          const warp = nv * 2.6;
          bruit(X / 260, Y / 260, 93);
          const wave = (X * 0.8 + Y * 0.6) / 190 + warp + nv * 0.5;
          const f = wave - Math.floor(wave);
          // Dos au vent en pente douce, chute raide derrière la crête
          const shape = f < 0.72 ? lisse(f, 0, 0.78) : lisse(1 - f, 0, 0.3);
          add(shape * 9 * field * (0.6 + nv), 170, true);
        }
      }
    }
    this.hauteur = base + h * edge;
    this.parent = base + hp * edge;
    return this.hauteur;
  }

  /** Altitude du sol sous une direction, à la finesse la plus grande (pilotage, robots, cailloux). */
  sous(d, pas = PAS_FIN) {
    const { face, a, b } = versFace(d[0], d[1], d[2]);
    return this.detail(face, a, b, d, pas, this.G || (this.G = [0, 0, 0]));
  }
}

const nvStrate = (X, Y) => { bruit(X / 2600, Y / 2600, 61); return nv * 0.5; };

// Poids de Catmull-Rom (0 à 3) et leurs dérivées (4 à 7)
function poids(t, out) {
  const t2 = t * t, t3 = t2 * t;
  out[0] = -0.5 * t + t2 - 0.5 * t3;
  out[1] = 1 - 2.5 * t2 + 1.5 * t3;
  out[2] = 0.5 * t + 2 * t2 - 1.5 * t3;
  out[3] = -0.5 * t2 + 0.5 * t3;
  out[4] = -0.5 + 2 * t - 1.5 * t2;
  out[5] = -5 * t + 4.5 * t2;
  out[6] = 0.5 + 4 * t - 4.5 * t2;
  out[7] = -t + 1.5 * t2;
}

/** Télécharge et décode une carte écrite par tools/relief_mars.py. */
export async function charger(url, largeur, avance) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const total = Number(response.headers.get("content-length")) || (largeur > 3000 ? 6.2e6 : 1.8e6);
  let seen = 0;
  const count = new TransformStream({
    transform(chunk, out) {
      seen += chunk.length;
      avance?.(Math.min(1, seen / total));
      out.enqueue(chunk);
    },
  });
  const raw = new Uint8Array(await new Response(response.body.pipeThrough(count).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const w = largeur, h = largeur / 2, n = w * h;
  if (raw.length !== n * 2) throw new Error("relief incomplet");
  const q = new Int16Array(n);
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o++) {
      const code = raw[o] | (raw[o + n] << 8);
      const left = x ? q[o - 1] : 0, up = y ? q[o - w] : 0, corner = x && y ? q[o - w - 1] : 0;
      const sum = left + up - corner;
      const lo = left < up ? left : up, hi = left < up ? up : left;
      q[o] = (sum < lo ? lo : sum > hi ? hi : sum) + (code & 1 ? -((code + 1) >> 1) : code >> 1);
    }
  }
  return new Relief(w, h, q);
}
