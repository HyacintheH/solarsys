/**
 * Mondes lointains du voyage « Ceinture de Kuiper » : Hauméa, Makémaké, Éris et Arrokoth, à leur vraie place
 * et à leur vraie taille. Construits seulement quand le voyage s'y rend.
 * Personne n'a vu les trois premiers de près : leur surface est une vue d'artiste (Gemini, img/gen/kuiper/).
 */
import * as THREE from "three";
import { enUnites, UA } from "./Echelle.js";
import { loadGen } from "./TextureLibrary.js";

const RAD = Math.PI / 180;
// a en UA, angles en degrés, M à la date J2000 + epoch jours (éléments JPL arrondis)
const MONDES = {
  haumea: { a: 43.0, e: 0.196, i: 28.2, node: 122.2, peri: 239.0, M: 222.3, epoch: 9456, size: [1161, 513, 852], tone: [1, 1, 1], tile: 1.1, tilt: 24, spin: 0.16 },
  makemake: { a: 45.5, e: 0.160, i: 29.0, node: 79.3, peri: 297.0, M: 170.5, epoch: 9456, size: [717, 710, 717], tone: [1.12, 0.98, 0.9], tile: 0.9, tilt: 12, spin: 0.03 },
  eris: { a: 67.9, e: 0.439, i: 44.0, node: 36.0, peri: 150.9, M: 211.0, epoch: 9456, size: [1163, 1163, 1163], tone: [1, 0.99, 0.95], tile: 0.8, tilt: 30, spin: 0.02 },
  arrokoth: { a: 44.2, e: 0.038, i: 2.45, node: 159.0, peri: 176.0, M: 315.2, epoch: 9456, tone: [2.1, 1.75, 1.6], tile: 1.0, tilt: 60, spin: 0.05 },
};
const LUNES = {
  haumea: [{ km: 160, at: 49880, angle: 0.7 }, { km: 85, at: 25650, angle: 2.6 }],
  makemake: [{ km: 85, at: 21000, angle: 1.1, dark: true }],
  eris: [{ km: 308, at: 37300, angle: 2.2, dark: true }],
};

/** Position héliocentrique du jour, dans le repère de la scène (nord de l'écliptique vers le haut). */
function place(m, out) {
  const days = (Date.now() - 946728000000) / 86400000 - m.epoch;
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

// Arrokoth : deux lobes aplatis, soudés par un cou étroit et plus clair (dimensions de New Horizons)
function arrokothGeometry() {
  const lobes = [
    { c: [-7.6, 0, 0], r: [10.3, 4.9, 10.0] },
    { c: [9.7, 0.4, 0], r: [7.7, 4.9, 6.9] },
  ];
  // Surface obtenue en marchant depuis l'extérieur vers l'union adoucie des deux ellipsoïdes
  const field = (p) => {
    const d = lobes.map(({ c, r }) => {
      const x = (p.x - c[0]) / r[0], y = (p.y - c[1]) / r[1], z = (p.z - c[2]) / r[2];
      return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(...r);
    });
    const k = 2.4;
    const h = THREE.MathUtils.clamp(0.5 + (0.5 * (d[1] - d[0])) / k, 0, 1);
    return d[1] * (1 - h) + d[0] * h - k * h * (1 - h);
  };
  const parts = lobes.map(({ c, r }, index) => {
    const g = new THREE.SphereGeometry(1, 128, 96);
    const pos = g.attributes.position;
    const p = new THREE.Vector3();
    const dir = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      dir.fromBufferAttribute(pos, i);
      let t = 1.35;
      for (let k = 0; k < 160; k++) {
        p.set(c[0] + dir.x * r[0] * t, c[1] + dir.y * r[1] * t, c[2] + dir.z * r[2] * t);
        const d = field(p);
        if (d < 0.004) break;
        t -= (d / Math.max(...r)) * 0.45;
        if (t < 0.05) break;
      }
      const bumps = 0.09 * Math.sin(p.x * 0.61 + index * 2) * Math.cos(p.z * 0.53 + 1.1) + 0.05 * Math.sin(p.z * 1.07 + p.x * 0.83) * Math.cos(p.x * 1.21 - p.z * 0.4);
      p.addScaledVector(dir, bumps);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    return g;
  });
  return parts;
}

export function createKuiperBody(name, scene) {
  const m = MONDES[name];
  const group = new THREE.Group();
  place(m, group.position);
  group.rotation.set(0, 0.4, m.tilt * RAD);
  const material = new THREE.MeshStandardMaterial({ color: 0x9a8f86, roughness: 0.92, metalness: 0 });
  const surface = new THREE.Group();
  let radius;
  if (name === "arrokoth") {
    radius = enUnites(18);
    arrokothGeometry().forEach((g) => surface.add(new THREE.Mesh(g.scale(enUnites(1), enUnites(1), enUnites(1)), material)));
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
  (LUNES[name] || []).forEach(({ km, at, angle, dark }) => {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(enUnites(km), 48, 32), new THREE.MeshStandardMaterial({ color: dark ? 0x3a3532 : 0xd9dee2, roughness: 0.95 }));
    moon.position.set(Math.cos(angle) * enUnites(at), 0, Math.sin(angle) * enUnites(at));
    group.add(moon);
  });
  scene.add(group);
  return {
    name, mesh: group, surface, radius, planet: null,
    ready: dress(material, name, m, radius),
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
