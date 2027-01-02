/**
 * Mondes lointains du voyage « Ceinture de Kuiper » : Hauméa, Makémaké, Éris et Arrokoth, à leur vraie place
 * et à leur vraie taille. Construits seulement quand le voyage s'y rend.
 * Personne n'a vu les trois premiers de près : leur surface est une vue d'artiste (Gemini, img/gen/kuiper/ ; relief calculé).
 */
import * as THREE from "three";
import { enUnites, UA } from "./Echelle.js";
import { RELIEF, loadRelief } from "./Relief.js";
import { loadGen } from "./TextureLibrary.js";

const RAD = Math.PI / 180;
// a en UA, angles en degrés, M à la date J2000 + epoch jours (éléments JPL arrondis)
const MONDES = {
  haumea: { a: 43.0, e: 0.196, i: 28.2, node: 122.2, peri: 239.0, M: 222.3, epoch: 9456, size: [1161, 513, 852], tone: [0.78, 0.81, 0.86], tile: 1.1, tilt: 24, spin: 0.16 },
  makemake: { a: 45.5, e: 0.160, i: 29.0, node: 79.3, peri: 297.0, M: 170.5, epoch: 9456, size: [717, 710, 717], tone: [1.12, 0.98, 0.9], tile: 0.9, tilt: 12, spin: 0.03 },
  eris: { a: 67.9, e: 0.439, i: 44.0, node: 36.0, peri: 150.9, M: 211.0, epoch: 9456, size: [1163, 1163, 1163], tilt: 30, spin: 0.02 },
  arrokoth: { a: 44.2, e: 0.038, i: 2.45, node: 159.0, peri: 176.0, M: 315.2, epoch: 9456, spin: 0.05 },
};
const LUNES = {
  haumea: [{ km: 160, at: 49880, angle: 0.7 }, { km: 85, at: 25650, angle: 2.6 }],
  makemake: [{ km: 85, at: 21000, angle: 1.1, dark: true }],
  eris: [{ km: 308, at: 37300, angle: 2.2, dark: true }],
};

/** Position héliocentrique à une date (ms), dans le repère de la scène (nord de l'écliptique vers le haut). */
export function place(m, out, when = Date.now()) {
  const days = (when - 946728000000) / 86400000 - m.epoch;
  const M = (m.M + (days / (365.25 * Math.pow(m.a, 1.5))) * 360) * RAD;
  let E = M;
  for (let k = 0; k < 12; k++) E -= (E - m.e * Math.sin(E) - M) / (1 - m.e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + m.e) * Math.sin(E / 2), Math.sqrt(1 - m.e) * Math.cos(E / 2));
  const r = m.a * (1 - m.e * Math.cos(E)) * UA;
  const u = nu + m.peri * RAD;
  const O = m.node * RAD;
  const i = m.i * RAD;
  return out.set(
    r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(i)),
    r * Math.sin(u) * Math.sin(i),
    -r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(i)),
  );
}

/** Une image carrée posée sans couture sur n'importe quelle forme (projection sur trois axes). */
function dress(material, name, { tile, tone }, radius) {
  return loadGen(`kuiper/${name}`).then((tex) => {
    if (!tex) return;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    material.color.setRGB(...tone);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSkin = { value: tex };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vP;\nvarying vec3 vN;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvP = position / ${radius.toFixed(4)};\nvN = normal;`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform sampler2D uSkin;
          uniform mat3 normalMatrix;
          varying vec3 vP;
          varying vec3 vN;
          vec3 skin(vec3 p, vec3 w) {
            return texture2D(uSkin, p.zy).rgb * w.x + texture2D(uSkin, p.xz + 0.37).rgb * w.y + texture2D(uSkin, p.xy + 0.71).rgb * w.z;
          }`)
        .replace("#include <map_fragment>", `
          vec3 w = pow(abs(normalize(vN)), vec3(4.0));
          w /= w.x + w.y + w.z;
          vec3 q = vP * ${(tile * 0.5).toFixed(3)};
          // Deux échelles mêlées : le motif ne se répète pas à l'œil
          vec3 large = skin(q * 0.43 + 0.2, w);
          vec3 fine = skin(q * 1.9, w);
          vec3 tone = skin(q, w) * 0.5 + large * 0.3 + fine * 0.2;
          diffuseColor.rgb *= tone;`)
        .replace("#include <normal_fragment_maps>", `
          float h0 = dot(skin(q, w) + fine * 0.5, vec3(0.333));
          vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 grad = sign(det) * (dFdx(h0) * r1 + dFdy(h0) * r2);
          normal = normalize(abs(det) * normal + grad * ${(radius * 0.0035).toFixed(6)});`)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.35;");
    };
    material.customProgramCacheKey = () => `kuiper-${name}`;
    material.needsUpdate = true;
  });
}

const NOISE = `
  float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return noise3(p) * 0.5 + noise3(p * 2.1 + 3.7) * 0.27 + noise3(p * 4.3 + 8.1) * 0.15 + noise3(p * 8.9 + 1.3) * 0.08; }`;

// vP : point de la surface (rayons d'Éris, ou kilomètres sur Arrokoth) ; rend la couleur et la pente
const SURFACES = {
  // Hautes terres anciennes et cratérisées, à peine teintées ; plaines d'azote et de méthane gelés, blanches et lisses
  eris: `
    vec3 s1, s2, s3;
    vec2 a = relief(vP * 0.62, w, s1);
    vec2 b = relief(vP * 1.9 + 0.31, w, s2);
    vec2 c = relief(vP * 6.5 + 0.13, w, s3);
    float land = fbm(vP * 1.55 + 4.2) + (a.y - 0.5) * 0.16;
    float plain = smoothstep(0.545, 0.58, land);
    float shore = smoothstep(0.48, 0.545, land) * (1.0 - plain);
    float stain = smoothstep(0.42, 0.68, fbm(vP * 2.3 + 11.0));
    vec3 high = mix(vec3(0.6, 0.575, 0.555), vec3(0.47, 0.33, 0.27), stain);
    high *= 0.95 + a.x * 2.2 + b.x * 1.5 + c.x * 0.7 + (a.y - 0.5) * 0.5;
    high = mix(high, vec3(0.95, 0.94, 0.92), smoothstep(0.1, 0.36, b.x + a.x + (0.5 - b.y) * 0.45) * 0.75);
    // Cellules des plaines : de la glace qui remonte lentement, comme dans la plaine Spoutnik de Pluton
    float cells = dot(skin(vP * 1.15, w), vec3(0.333)) * 1.12;
    vec3 flats = vec3(1.1, 1.09, 1.06) * (0.1 + 0.9 * cells * cells * cells) * (0.93 + b.x * 0.5 + (fbm(vP * 5.0) - 0.5) * 0.3);
    tone = mix(high, flats, plain) * (1.0 - shore * 0.22);
    slope = (s1 * 0.62 + s2 * 0.5 + s3 * 0.26) * (1.0 - plain * 0.88);`,
  // Rouge sombre et doux, peu de cratères ; col et creux plus clairs, comme sur les images de New Horizons
  arrokoth: `
    vec3 s1, s2, s3;
    vec2 a = relief(vP / 17.0 + 0.4, w, s1);
    vec2 b = relief(vP / 6.1 + 0.13, w, s2);
    vec2 c = relief(vP / 1.9 + 0.57, w, s3);
    float patches = fbm(vP * 0.34 + 2.0);
    tone = mix(vec3(0.155, 0.062, 0.036), vec3(0.265, 0.125, 0.077), smoothstep(0.36, 0.66, patches));
    tone *= 0.95 + a.x * 2.2 + b.x * 1.6 + c.x * 0.9;
    float neck = 1.0 - smoothstep(0.5, 2.1, abs(vP.x - 2.35 + (patches - 0.5) * 1.6));
    float seam = smoothstep(0.25, 0.9, vSeam);
    float low = smoothstep(0.2, 0.42, b.x + a.x * 0.8 + (0.5 - b.y) * 0.55);
    tone = mix(tone, vec3(0.43, 0.27, 0.19), clamp(neck * 0.75 + seam * 0.22 + low * 0.55, 0.0, 0.85));
    slope = s1 * 0.5 + s2 * 0.42 + s3 * 0.3;`,
};

/** Surface calculée à partir du relief à cratères. */
async function sculpt(material, name, unit) {
  const [map, skin] = await Promise.all([loadRelief(), name === "eris" ? loadGen("kuiper/eris") : null]);
  if (!map) return;
  if (skin) { skin.wrapS = skin.wrapT = THREE.RepeatWrapping; skin.needsUpdate = true; }
  const seam = name === "arrokoth";
  material.color.setHex(0xffffff);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRelief = { value: map };
    shader.uniforms.uSkin = { value: skin };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vP;\nvarying vec3 vN;\nvarying float vSeam;${seam ? "\nattribute float aSeam;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvP = position / ${unit.toPrecision(8)};\nvN = normal;\nvSeam = ${seam ? "aSeam" : "0.0"};`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${RELIEF}
        ${NOISE}
        uniform sampler2D uSkin;
        uniform mat3 normalMatrix;
        varying vec3 vP;
        varying vec3 vN;
        varying float vSeam;
        vec3 skin(vec3 p, vec3 w) {
          return texture2D(uSkin, p.zy).rgb * w.x + texture2D(uSkin, p.xz + 0.37).rgb * w.y + texture2D(uSkin, p.xy + 0.71).rgb * w.z;
        }`)
      .replace("#include <map_fragment>", `
        vec3 flatN = normalize(vN);
        vec3 w = axes(flatN);
        vec3 tone, slope;
        ${SURFACES[name]}
        diffuseColor.rgb = max(tone, 0.01);`)
      .replace("#include <normal_fragment_maps>", "normal = normalize(normalMatrix * tilt(flatN, slope));")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.35;");
  };
  material.customProgramCacheKey = () => `sculpte-${name}`;
  material.needsUpdate = true;
}

/**
 * Arrokoth, en kilomètres : deux lobes aplatis soudés par un col (dimensions de New Horizons). Le grand est
 * un assemblage de buttes ; le petit porte un vaste cratère. Un seul maillage, vu depuis le col : tout point
 * de la surface s'atteint en ligne droite.
 */
function arrokothGeometry() {
  const lobes = [{ c: [-7.6, 0, 0], r: [10.3, 4.7, 10.0] }, { c: [9.7, 0.3, 0], r: [7.7, 4.8, 6.9] }];
  const K = 2.2;
  const field = (x, y, z) => {
    const [a, b] = lobes.map(({ c, r }) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * r[1]);
    const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (b - a)) / K));
    return b * (1 - h) + a * h - K * h * (1 - h);
  };
  const buttes = [[-7.4, 0.3], [-12.6, 4.6], [-13.4, -2.4], [-8.6, -7.2], [-2.6, -5.6], [-2.2, 5.4], [-8.0, 7.6], [-16.6, 1.2]];
  const O = [2.35, 0.1, 0];
  const reach = (dx, dy, dz) => {
    let lo = 0, hi = 24;
    for (let k = 0; k < 18; k++) {
      const t = (lo + hi) / 2;
      if (field(O[0] + dx * t, O[1] + dy * t, O[2] + dz * t) < 0) lo = t; else hi = t;
    }
    return lo;
  };
  const T = 192, P = 232, DENSE = 150;
  const position = [], seams = [], index = [];
  for (let i = 0; i < T; i++) {
    const th = (i / T) * Math.PI * 2;
    const cy = Math.cos(th), cz = Math.sin(th);
    const at = (phi) => {
      const s = Math.sin(phi), dx = Math.cos(phi);
      const r = reach(dx, cy * s, cz * s);
      return [O[0] + dx * r, O[1] + cy * s * r, O[2] + cz * s * r];
    };
    // Des points régulièrement espacés le long du profil, et non en angle : le col reste fin
    const arc = [0];
    let last = at(0);
    for (let j = 1; j <= DENSE; j++) {
      const p = at((j / DENSE) * Math.PI);
      arc.push(arc[j - 1] + Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]));
      last = p;
    }
    let j = 0;
    for (let k = 0; k <= P; k++) {
      const want = (k / P) * arc[DENSE];
      while (j < DENSE - 1 && arc[j + 1] < want) j++;
      const [x, y, z] = at(((j + (want - arc[j]) / (arc[j + 1] - arc[j] || 1)) / DENSE) * Math.PI);
      // Limites des buttes (creux clairs) sur les grandes faces, et cratère du petit lobe
      const wx = x + 1.1 * Math.sin(z * 0.62 + 0.8) + 0.5 * Math.sin(z * 1.7 + x);
      const wz = z + 1.1 * Math.sin(x * 0.55 + 2.1) + 0.5 * Math.sin(x * 1.9 - z * 0.6);
      const ranked = buttes.map(([bx, bz]) => Math.hypot(wx - bx, wz - bz)).sort((m, n) => m - n);
      const uneven = 0.5 + 0.5 * Math.sin(x * 0.8 + z * 0.55 + 1.3);
      const face = Math.min(1, Math.max(0, (Math.abs(y) - 1.2) / 1.6)) * Math.min(1, Math.max(0, (1.2 - x) / 2));
      const seam = Math.exp(-(((ranked[1] - ranked[0]) / 0.6) ** 2)) * face * uneven;
      const dome = Math.max(0, 1 - ranked[0] / 4.4) * face;
      const u = Math.hypot(x - 12.4, y - 3.6, z - 1.6) / 3.5;
      const bowl = u < 1 ? (u * u - 1) * 0.95 + 0.16 * u * u : u < 2 ? 0.16 * Math.exp(-(u - 1) * 4) : 0;
      const wave = 0.16 * Math.sin(x * 0.71 + 1) * Math.cos(z * 0.63) + 0.09 * Math.sin(z * 1.37 + x * 0.93) * Math.cos(x * 1.51 - y);
      const up = dome * 0.55 - seam * 0.2 + bowl + wave;
      position.push(x, y + Math.sign(y) * Math.min(1, Math.abs(y) / 2) * up, z);
      seams.push(seam);
    }
  }
  for (let i = 0; i < T; i++) for (let k = 0; k < P; k++) {
    const a = i * (P + 1) + k, b = ((i + 1) % T) * (P + 1) + k;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("aSeam", new THREE.Float32BufferAttribute(seams, 1));
  g.setIndex(index);
  const km = enUnites(1);
  g.scale(km, km, km);
  g.computeVertexNormals();
  // Aux deux pointes, tous les profils se rejoignent : une seule normale
  for (let i = 0; i < T; i++) {
    g.attributes.normal.setXYZ(i * (P + 1), 1, 0, 0);
    g.attributes.normal.setXYZ(i * (P + 1) + P, -1, 0, 0);
  }
  return g;
}

export function createKuiperBody(name, scene) {
  const m = MONDES[name];
  const group = new THREE.Group();
  place(m, group.position);
  group.rotation.set(0, 0.4, (m.tilt || 0) * RAD);
  const material = new THREE.MeshStandardMaterial({ color: 0x9a8f86, roughness: 0.92, metalness: 0 });
  const surface = new THREE.Group();
  let radius;
  if (name === "arrokoth") {
    radius = enUnites(18);
    surface.add(new THREE.Mesh(arrokothGeometry(), material));
    // Son axe pointe presque vers le Soleil, comme au passage de New Horizons : on voit ses grandes faces
    const pole = group.position.clone().normalize().negate().multiplyScalar(0.72).add(new THREE.Vector3(0.1, 0.62, 0));
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pole.normalize());
  } else {
    radius = enUnites(m.size[0]);
    const g = new THREE.SphereGeometry(1, 192, 128);
    g.scale(...m.size.map(enUnites));
    g.computeVertexNormals();
    surface.add(new THREE.Mesh(g, material));
  }
  group.add(surface);

  if (name === "haumea") {
    // Anneau de 70 km de large à 2 287 km du centre, dans le plan de l'équateur
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(enUnites(2252), enUnites(2322), 256, 1),
      new THREE.MeshBasicMaterial({ color: 0x9fa6ad, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
  }
  const moons = (LUNES[name] || []).map(({ km, at, angle, dark }) => {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(enUnites(km), 48, 32), new THREE.MeshStandardMaterial({ color: dark ? 0x3a3532 : 0xd9dee2, roughness: 0.95 }));
    moon.position.set(Math.cos(angle) * enUnites(at), 0, Math.sin(angle) * enUnites(at));
    group.add(moon);
    return { mesh: moon, radius: enUnites(km) };
  });
  scene.add(group);
  return {
    name, mesh: group, surface, radius, moons, planet: null,
    ready: m.tile ? dress(material, name, m, radius) : sculpt(material, name, name === "arrokoth" ? enUnites(1) : radius),
    // Rotation très accélérée : Hauméa tourne en 4 h, on doit la voir tourner
    spin: (dt) => { surface.rotation.y += m.spin * dt; },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    },
  };
}

const COULEURS = [[0.62, 0.42, 0.33], [0.72, 0.6, 0.52], [0.66, 0.7, 0.76], [0.5, 0.36, 0.32]];

/**
 * La ceinture vue d'en haut, d'après ses vraies familles : plutinos (39,4 UA), noyau froid et mince (42 à 47,5 UA),
 * population chaude et inclinée, twotinos (47,8 UA), disque épars. Le bord s'arrête net vers 48 UA.
 */
export function createBelt(count) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  for (let k = 0; k < count; k++) {
    const pick = Math.random();
    let a, e, inc, tint;
    if (pick < 0.22) { a = 39.4 + gauss() * 0.25; e = 0.1 + Math.random() * 0.2; inc = Math.abs(gauss()) * 22; tint = 1; }
    else if (pick < 0.6) { a = 44.2 + gauss() * 1.9; e = Math.random() * 0.07; inc = Math.abs(gauss()) * 3.5; tint = 0; }
    else if (pick < 0.86) { a = 40.5 + Math.random() * 7; e = 0.04 + Math.random() * 0.13; inc = Math.abs(gauss()) * 32; tint = 2; }
    else if (pick < 0.9) { a = 47.8 + gauss() * 0.2; e = 0.12 + Math.random() * 0.2; inc = Math.abs(gauss()) * 18; tint = 3; }
    else { const q = 32 + Math.random() * 6; a = 50 + Math.pow(Math.random(), 2) * 45; e = 1 - q / a; inc = Math.abs(gauss()) * 28; tint = 2; }
    const M = Math.random() * Math.PI * 2;
    let E = M;
    for (let j = 0; j < 5; j++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const r = a * (1 - e * Math.cos(E)) * UA;
    const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    const u = nu + Math.random() * Math.PI * 2;
    const node = Math.random() * Math.PI * 2;
    const i = inc * RAD;
    positions.set([
      r * (Math.cos(node) * Math.cos(u) - Math.sin(node) * Math.sin(u) * Math.cos(i)),
      r * Math.sin(u) * Math.sin(i),
      r * (Math.sin(node) * Math.cos(u) + Math.cos(node) * Math.sin(u) * Math.cos(i)),
    ], k * 3);
    const shade = 0.35 + Math.pow(Math.random(), 3) * 0.9; // beaucoup de faibles, quelques brillants
    colors.set(COULEURS[tint].map((c) => c * shade), k * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 1.5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false,
  }));
}
