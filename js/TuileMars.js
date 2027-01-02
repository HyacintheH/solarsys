/**
 * Ouvrier (Web Worker) du survol de Mars : fabrique les tuiles de terrain hors du fil principal,
 * pour que leur arrivée ne fasse jamais saccader l'image.
 */
import { CASES, DEMI_FACE, RAYON, Relief, charger, poser, versDirection } from "./ReliefMars.js";

let relief = null;
let cases = CASES;

// Nombre à virgule sur 16 bits, format des textures de normales
const view = new DataView(new ArrayBuffer(4));
function demi(value) {
  view.setFloat32(0, value);
  const bits = view.getInt32(0);
  const sign = (bits >> 16) & 0x8000;
  const exp = ((bits >> 23) & 255) - 112;
  if (exp <= 0) return sign;
  return sign | (exp << 10) | ((bits >> 13) & 0x3ff);
}

function tuile({ face, niveau, i, j }) {
  const N = cases, M = N * 2; // M : mailles des normales
  const size = 2 / 2 ** niveau;
  const a0 = -1 + i * size, b0 = -1 + j * size;
  const pas = (size * DEMI_FACE) / M;
  const W = M + 3; // une rangée de plus de chaque côté
  const px = new Float64Array(W * W), py = new Float64Array(W * W), pz = new Float64Array(W * W);
  const alt = new Float64Array(W * W), coarse = new Float64Array(W * W);
  const d = [0, 0, 0], G = [0, 0, 0];

  versDirection(face, a0 + size / 2, b0 + size / 2, d);
  const hc = relief.detail(face, a0 + size / 2, b0 + size / 2, d, pas, G);
  const cx = d[0] * (RAYON + hc), cy = d[1] * (RAYON + hc), cz = d[2] * (RAYON + hc);
  let low = Infinity, high = -Infinity;
  for (let y = 0, o = 0; y < W; y++) {
    for (let x = 0; x < W; x++, o++) {
      const a = a0 + ((x - 1) / M) * size, b = b0 + ((y - 1) / M) * size;
      versDirection(face, a, b, d);
      const h = (alt[o] = relief.detail(face, a, b, d, pas, G));
      coarse[o] = relief.parent;
      if (h < low) low = h;
      if (h > high) high = h;
      const r = RAYON + h;
      px[o] = d[0] * r - cx;
      py[o] = d[1] * r - cy;
      pz[o] = d[2] * r - cz;
    }
  }

  // Normales, et creux (4e canal) pour assombrir les fonds de ravine
  const L = M + 1;
  const normals = new Uint16Array(L * L * 4);
  for (let y = 0, o = 0; y < L; y++) {
    for (let x = 0; x < L; x++, o += 4) {
      const c = (y + 1) * W + x + 1;
      const ux = px[c + 1] - px[c - 1], uy = py[c + 1] - py[c - 1], uz = pz[c + 1] - pz[c - 1];
      const vx = px[c + W] - px[c - W], vy = py[c + W] - py[c - W], vz = pz[c + W] - pz[c - W];
      const x1 = uy * vz - uz * vy, y1 = uz * vx - ux * vz, z1 = ux * vy - uy * vx;
      const k = 1 / Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
      normals[o] = demi(x1 * k);
      normals[o + 1] = demi(y1 * k);
      normals[o + 2] = demi(z1 * k);
      normals[o + 3] = demi((alt[c + 1] + alt[c - 1] + alt[c + W] + alt[c - W] - 4 * alt[c]) / (4 * pas));
    }
  }

  // Maillage : une ligne sur deux, plus une jupe tout autour pour boucher les raccords
  const E = N + 1;
  const count = E * E + 4 * E;
  const position = new Float32Array(count * 3);
  const extra = new Float32Array(count * 2); // écart vers la tuile parente, altitude
  const grid = new Float32Array(count * 2);
  const skirt = pas * 7 + 4;
  let radius = 0;
  const put = (o, x, y, drop) => {
    const c = (y * 2 + 1) * W + x * 2 + 1;
    // Le parent n'a qu'un sommet sur deux : entre les siens, il passe tout droit
    const ex = x & 1, ey = y & 1;
    let parent;
    if (!ex && !ey) parent = coarse[c];
    else if (ex && !ey) parent = (coarse[c - 2] + coarse[c + 2]) / 2;
    else if (!ex) parent = (coarse[c - 2 * W] + coarse[c + 2 * W]) / 2;
    else parent = (coarse[c - 2 * W - 2] + coarse[c + 2 * W + 2]) / 2;
    const k = drop / RAYON;
    position[o * 3] = px[c] - (px[c] + cx) * k;
    position[o * 3 + 1] = py[c] - (py[c] + cy) * k;
    position[o * 3 + 2] = pz[c] - (pz[c] + cz) * k;
    extra[o * 2] = parent - alt[c];
    extra[o * 2 + 1] = alt[c];
    grid[o * 2] = x / N;
    grid[o * 2 + 1] = y / N;
    radius = Math.max(radius, Math.hypot(position[o * 3], position[o * 3 + 1], position[o * 3 + 2]));
  };
  let o = 0;
  for (let y = 0; y < E; y++) for (let x = 0; x < E; x++) put(o++, x, y, 0);
  for (let x = 0; x < E; x++) put(o++, x, 0, skirt);
  for (let x = 0; x < E; x++) put(o++, x, N, skirt);
  for (let y = 0; y < E; y++) put(o++, 0, y, skirt);
  for (let y = 0; y < E; y++) put(o++, N, y, skirt);
  return { centre: [cx, cy, cz], altitude: hc, low, high, radius, position, extra, grid, normals };
}

self.onmessage = async ({ data }) => {
  if (data.carte) {
    cases = data.cases;
    poser(data.places);
    relief = new Relief(data.carte.w, data.carte.h, data.carte.points);
    return;
  }
  if (data.charger) {
    try {
      const r = await charger(data.charger, data.largeur, (p) => self.postMessage({ avance: p }));
      self.postMessage({ carte: { w: r.w, h: r.h, points: r.points } }, [r.points.buffer]);
    } catch (error) {
      self.postMessage({ erreur: String(error) });
    }
    return;
  }
  const t = tuile(data);
  self.postMessage({ cle: data.cle, tuile: t }, [t.position.buffer, t.extra.buffer, t.grid.buffer, t.normals.buffer]);
};
