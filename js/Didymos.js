/**
 * Didymos et sa petite lune Dimorphos, cibles des sondes DART et Hera.
 * Leur orbite autour du Soleil est la vraie, à la date du simulateur. Sur place, l'échelle change :
 * 1 unité = 3 m (et non 20 km), sinon le vaisseau serait plus gros que les deux astres réunis.
 * Tailles et distance entre eux restent justes l'une par rapport à l'autre ; leur ballet est ralenti.
 * Forme générale d'après DART ; le détail du relief et des rochers est une vue d'artiste, calculée.
 */
import * as THREE from "three";
import { place } from "./Kuiper.js";
import { RELIEF, loadRelief } from "./Relief.js";
import { createDot } from "./Point.js";

export const KM_PAR_UNITE_ICI = 0.003;
const metres = (m) => m / 1000 / KM_PAR_UNITE_ICI;
const RAD = Math.PI / 180;

// Éléments JPL (Didymos) : a en UA, angles en degrés, époque JD 2459600,5
const ORBITE = { a: 1.6427, e: 0.3833, i: 3.41, node: 73.2, peri: 319.32, M: 232.01, epoch: 8055.5 };
const ECART = metres(1190);
const TOUR = 11.37; // heures, depuis l'impact de DART
const JOUR = 2.26; // heures : un tour de Didymos sur lui-même
const RALENTI = 1 / 60; // à x1, une minute par seconde
const DEPART = 0.16; // Dimorphos arrive juste avant l'alignement : son ombre passe alors sur Didymos

// Demi-axes, en unités : vus par DART, ramenés à 730 m et 151 m de diamètre moyen
const GRAND = [405, 296, 406].map(metres);
const PETIT = [88.5, 58, 87].map(metres);

// Pôle de l'orbite de Dimorphos : longitude 313°, latitude -79° (il tourne donc à l'envers)
const POLE = new THREE.Vector3(
  Math.cos(-79 * RAD) * Math.cos(313 * RAD), Math.sin(-79 * RAD), -Math.cos(-79 * RAD) * Math.sin(313 * RAD));

/** Hasard reproductible : mêmes astres à chaque visite. */
function dice(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let k = Math.imul(s ^ (s >>> 15), 1 | s);
    k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const ease = (f) => f * f * (3 - 2 * f);
  const u = ease(x - i), v = ease(y - j), w = ease(z - k);
  const mix = (a, b, f) => a + (b - a) * f;
  const row = (b, c) => mix(hash(i, b, c), hash(i + 1, b, c), u);
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w) * 2 - 1;
}
const rough = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.28 + noise(x * 4.6, y * 4.6 + 9, z * 4.6) * 0.17;

/** Creux d'un cratère de rayon angulaire w, vu d'une direction à l'écart `away` de son centre. */
function bowl(away, w, depth) {
  const u = away / w;
  if (u > 2) return 0;
  return u < 1 ? depth * (u * u - 1) + depth * 0.22 * u * u : depth * 0.22 * Math.exp(-(u - 1) * 4);
}
const unit = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

/** Distance du centre à la surface, dans une direction (unitaire) du repère de l'astre. */
const didymosPits = [[unit(0.5, 0.55, 0.7), 0.3, 0.045], [unit(-0.8, -0.35, 0.4), 0.36, 0.05], [unit(-0.2, 0.7, -0.7), 0.24, 0.035], [unit(0.75, -0.5, -0.5), 0.22, 0.03]];
function didymosRadius(d) {
  // Une toupie : flancs presque droits, bourrelet à l'équateur
  const p = 1.72;
  const r = Math.pow(Math.pow(Math.hypot(d.x / GRAND[0], d.z / GRAND[2]), p) + Math.pow(Math.abs(d.y) / GRAND[1], p), -1 / p);
  // Le voisinage de l'équateur est plus lisse, comme sur les images de Hera
  const calm = 1 - 0.65 * Math.exp(-((d.y / 0.22) ** 2));
  let k = 1.035 + rough(d.x * 1.7 + 3, d.y * 1.7, d.z * 1.7) * 0.075 + rough(d.x * 6.5, d.y * 6.5, d.z * 6.5) * 0.028 * calm;
  for (const [c, w, depth] of didymosPits) k += bowl(d.angleTo(c), w, depth);
  return r * k;
}

// Face avant de Dimorphos, celle que DART a percutée : tout un côté aplati, et un creux
const FACE = unit(0.12, 0.08, -1);
function dimorphosRadius(d) {
  let r = 1 / Math.hypot(d.x / PETIT[0], d.y / PETIT[1], d.z / PETIT[2]);
  r *= 1.02 + rough(d.x * 2.1 + 8, d.y * 2.1, d.z * 2.1) * 0.13 + rough(d.x * 7, d.y * 7 + 2, d.z * 7) * 0.045;
  const facing = d.dot(FACE);
  if (facing > 0.05) {
    const flat = (PETIT[2] * (0.74 + 0.05 * noise(d.x * 4, d.y * 4, 3))) / facing;
    const h = THREE.MathUtils.clamp(0.5 + (flat - r) / 5, 0, 1); // raccord arrondi
    r = flat * (1 - h) + r * h - 2.5 * h * (1 - h);
  }
  return r * (1 + bowl(d.angleTo(FACE), 0.34, 0.07));
}

/** Une sphère déformée, aux normales calculées sur la forme : aucune couture. */
function sculpt(radiusAt, across, down) {
  const g = new THREE.SphereGeometry(1, across, down);
  const { position, normal } = g.attributes;
  const d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const at = (out, along, step) => { out.copy(d).addScaledVector(along, step).normalize(); return out.multiplyScalar(radiusAt(out)); };
  const step = 2 / across;
  for (let i = 0; i < position.count; i++) {
    d.fromBufferAttribute(position, i).normalize();
    side.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize();
    up.crossVectors(d, side);
    at(a, side, step).sub(at(new THREE.Vector3(), side, -step));
    at(b, up, step).sub(at(new THREE.Vector3(), up, -step));
    a.cross(b).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    d.multiplyScalar(radiusAt(d));
    position.setXYZ(i, d.x, d.y, d.z);
  }
  g.computeBoundingSphere();
  return g;
}

function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Arrondi au hasard en facettes : un éclat de roche plutôt qu'une boule
    const k = 0.84 + noise(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3) * 0.3 + noise(v.x * 3 + seed, v.y * 3, v.z * 3) * 0.1;
    p.setXYZ(i, v.x * k * 1.15, v.y * k * 0.75, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Rochers posés sur la surface : beaucoup de petits, quelques gros, à demi enfouis. */
function boulders(radiusAt, material, { count, min, max, seed, keep = () => true }) {
  const random = dice(seed);
  const group = new THREE.Group();
  const d = new THREE.Vector3(), size = new THREE.Vector3(), color = new THREE.Color();
  const q = new THREE.Quaternion(), turn = new THREE.Quaternion(), m = new THREE.Matrix4();
  const Y = new THREE.Vector3(0, 1, 0);
  for (let kind = 0; kind < 3; kind++) {
    const each = Math.round(count / 3);
    const mesh = new THREE.InstancedMesh(rockGeometry(kind * 7 + seed), material, each);
    for (let i = 0; i < each; i++) {
      do { d.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.01 || !keep(d.normalize(), random));
      const s = Math.min(max, min * Math.pow(1 - random() * 0.9995, -1 / 2.1));
      q.setFromUnitVectors(Y, d).multiply(turn.setFromAxisAngle(Y, random() * 6.283));
      size.set(s * (0.8 + random() * 0.5), s * (0.7 + random() * 0.5), s * (0.8 + random() * 0.4));
      m.compose(d.multiplyScalar(radiusAt(d) + s * 0.12), q, size);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color.setScalar(0.82 + random() * 0.4));
    }
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

/**
 * Roche grise et poussiéreuse. L'ombre portée de l'autre astre est calculée dans le repère du couple,
 * petit et précis : les coordonnées de la scène sont bien trop grandes pour cela.
 */
function rockMaterial(shared, color, tile) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
  const own = { uBody: { value: new THREE.Matrix4() }, uOther: { value: new THREE.Vector4() }, uRelief: { value: null }, uBumps: { value: 0 } };
  material.userData = own;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own, { uToSun: shared.toSun });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uBody;\nvarying vec3 vRock;\nvarying vec3 vRockN;\nvarying vec3 vPair;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec4 placed = vec4(position, 1.0);
        vRockN = normal;
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
          vRockN = mat3(instanceMatrix) * normal;
        #endif
        vRock = placed.xyz;
        vPair = (uBody * placed).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${RELIEF}
        uniform mat3 normalMatrix;
        uniform vec3 uToSun;
        uniform vec4 uOther;
        uniform float uBumps;
        varying vec3 vRock;
        varying vec3 vRockN;
        varying vec3 vPair;`)
      .replace("#include <map_fragment>", `
        vec3 flatN = normalize(vRockN);
        vec3 w = axes(flatN);
        vec3 s1, s2, s3;
        vec2 a = relief(vRock / ${tile.toFixed(1)}, w, s1);
        vec2 b = relief(vRock / ${(tile / 3.7).toFixed(1)} + 0.31, w, s2);
        vec2 c = relief(vRock / ${(tile / 13).toFixed(1)} + 0.13, w, s3);
        diffuseColor.rgb *= 1.0 + uBumps * (a.x * 1.5 + b.x * 1.3 + c.x * 1.1);
        vec3 slope = (s1 * 0.35 + s2 * 0.45 + s3 * 0.5) * uBumps;`)
      .replace("#include <normal_fragment_maps>", `
        #ifndef USE_INSTANCING
          normal = normalize(normalMatrix * tilt(flatN, slope));
        #endif`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        vec3 gap = uOther.xyz - vPair;
        float ahead = dot(gap, uToSun);
        float miss = length(gap - uToSun * ahead);
        float lit = ahead > 0.0 ? smoothstep(uOther.w * 0.93, uOther.w * 1.05, miss) : 1.0;
        reflectedLight.directDiffuse *= lit;
        reflectedLight.directSpecular *= lit;
        reflectedLight.indirectDiffuse *= 0.16;`);
  };
  material.customProgramCacheKey = () => `didymos-${tile}`;
  return material;
}

/** group : le repère de la destination, tenu ici à sa vraie place autour du Soleil. */
export function createDidymos(group) {
  const shared = { toSun: { value: new THREE.Vector3(1, 0, 0) } };
  const plane = new THREE.Group(); // le plan où tourne Dimorphos, qui est aussi l'équateur de Didymos
  plane.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), POLE.clone().normalize());
  group.add(plane);
  const didymos = new THREE.Group();
  const dimorphos = new THREE.Group();
  plane.add(didymos, dimorphos);
  const dot = createDot(0xd9d2c8, 0.012, GRAND[0]);
  group.add(dot);

  const mats = { didymos: rockMaterial(shared, 0x9a9289, 105), dimorphos: rockMaterial(shared, 0xa39b91, 44) };
  let turned = 0; // heures écoulées dans le ballet ralenti
  let noon = 0; // angle de Dimorphos quand il passe devant le Soleil
  const local = new THREE.Vector3();
  const back = plane.quaternion.clone().invert();

  const settle = () => {
    shared.toSun.value.copy(group.position).negate().normalize();
    const angle = noon - DEPART + (turned / TOUR) * Math.PI * 2;
    dimorphos.position.set(Math.cos(angle) * ECART, 0, -Math.sin(angle) * ECART);
    dimorphos.rotation.y = angle; // toujours la même face vers Didymos
    didymos.rotation.y = (turned / JOUR) * Math.PI * 2;
    plane.updateMatrix();
    [[didymos, mats.didymos, dimorphos, 75], [dimorphos, mats.dimorphos, didymos, 372]].forEach(([body, material, other, shade]) => {
      body.updateMatrix();
      material.userData.uBody.value.multiplyMatrices(plane.matrix, body.matrix);
      local.copy(other.position).applyQuaternion(plane.quaternion);
      material.userData.uOther.value.set(local.x, local.y, local.z, metres(shade));
    });
  };
  const align = () => {
    turned = 0;
    local.copy(group.position).negate().applyQuaternion(back);
    noon = Math.atan2(-local.z, local.x);
  };
  const follow = (when) => place(ORBITE, group.position, when);

  follow(Date.now());
  align();
  settle();

  return {
    solids: [{ object: didymos, radius: GRAND[0] }, { object: dimorphos, radius: PETIT[0] }],
    bodies: { didymos, dimorphos },
    /** Heures simulées et date du simulateur. Le temps accéléré n'affole pas le ballet. */
    advance(hours, when) {
      follow(when);
      turned += Math.min(hours, 0.1) * RALENTI;
      settle();
    },
    face: (camera) => dot.userData.update(camera),
    /** Les deux astres ne sont construits que si l'on s'y rend. */
    load() {
      const phone = matchMedia("(pointer: coarse)").matches;
      const fine = phone ? 0.6 : 1;
      align();
      settle();
      // Un morceau à la fois, pour ne pas figer l'image pendant le saut
      const build = [
        () => didymos.add(new THREE.Mesh(sculpt(didymosRadius, Math.round(220 * fine), Math.round(140 * fine)), mats.didymos)),
        // Moins de rochers près de l'équateur, où la matière a glissé
        () => didymos.add(boulders(didymosRadius, mats.didymos, { count: 2400 * fine, min: metres(3), max: metres(38), seed: 11, keep: (d, random) => Math.abs(d.y) > 0.24 || random() < 0.25 })),
        () => dimorphos.add(new THREE.Mesh(sculpt(dimorphosRadius, Math.round(150 * fine), Math.round(96 * fine)), mats.dimorphos)),
        () => dimorphos.add(boulders(dimorphosRadius, mats.dimorphos, { count: 1500 * fine, min: metres(1.3), max: metres(8), seed: 29 })),
      ];
      const next = () => { build.shift()(); if (build.length) setTimeout(next, 30); };
      next();
      loadRelief().then((map) => {
        if (!map) return; // sans la carte, la forme et les rochers suffisent
        Object.values(mats).forEach(({ userData }) => { userData.uRelief.value = map; userData.uBumps.value = 1; });
      });
    },
  };
}
