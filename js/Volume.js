// Donne de l'épaisseur aux images du ciel : des milliers de grains placés en 3D, colorés d'après l'image.
import * as THREE from "three";

// Loi normale, bornée pour éviter les grains perdus loin de l'objet
const gauss = () => Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())));

// Pixels tirés au hasard, d'autant plus souvent qu'ils sont lumineux
function samples(image, count) {
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, n, n);
  const data = ctx.getImageData(0, 0, n, n).data;
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const x = Math.random() * n;
    const y = Math.random() * n;
    const i = (Math.floor(y) * n + Math.floor(x)) * 4;
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 765;
    if (lum < 0.07 || Math.random() > lum) continue;
    // u vers la droite, v vers le bas, de -0.5 à 0.5
    out.push({ u: x / n - 0.5, v: y / n - 0.5, lum, rgb: [data[i], data[i + 1], data[i + 2]].map((k) => (k / 255) ** 2.2) });
  }
  return out;
}

function cloud(points, size, opacity, map) {
  const position = new Float32Array(points.length * 3);
  const color = new Float32Array(points.length * 3);
  points.forEach((p, i) => {
    position.set(p.at, i * 3);
    color.set(p.rgb, i * 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    size, map, opacity, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}

/** Galaxie : disque dans le plan XZ, fin au bord et renflé au centre. */
export function galaxyVolume(image, width, { bulge = 0.06, thin = 0.022, map, count = 20000 }) {
  const group = new THREE.Group();
  const points = samples(image, count).map((p) => {
    const rad = Math.hypot(p.u, p.v) * 2;
    const height = gauss() * width * (thin + bulge * Math.exp(-((rad / 0.55) ** 2)));
    return { at: [p.u * width, height, p.v * width], rgb: p.rgb };
  });
  group.add(cloud(points, width * 0.006, 0.45, map));
  // Halo d'étoiles discrètes au-dessus et au-dessous du disque
  const halo = samples(image, 1500).map((p) => ({
    at: [p.u * width * 1.05 + gauss() * width * 0.05, gauss() * width * 0.08, p.v * width * 1.05 + gauss() * width * 0.05],
    rgb: p.rgb,
  }));
  group.add(cloud(halo, width * 0.0045, 0.65, map));
  return group;
}

/** Nébuleuse : plan XY face à +Z, le gaz lumineux s'avance. `shell` la gonfle en bulle (reste de supernova). */
export function nebulaVolume(image, width, { shell = false, map }) {
  const group = new THREE.Group();
  const depth = (p) => {
    if (!shell) return ((p.lum - 0.35) * 0.55 + gauss() * 0.18) * width;
    const bubble = Math.sqrt(Math.max(0, 0.16 - p.u * p.u - p.v * p.v));
    return (Math.random() < 0.5 ? -1 : 1) * bubble * width * (0.8 + 0.2 * Math.random()) + gauss() * width * 0.04;
  };
  const place = (p) => ({ at: [p.u * width, -p.v * width, depth(p)], rgb: p.rgb });
  // De larges bouffées de gaz, puis des grains plus fins
  group.add(cloud(samples(image, 2000).map(place), width * 0.065, 0.07, map));
  group.add(cloud(samples(image, 12000).map(place), width * 0.008, 0.4, map));
  return group;
}
