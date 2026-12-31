/**
 * Champs d'objets autour de la caméra : blocs de glace des anneaux de Saturne et corps de la ceinture de Kuiper.
 * Quelques milliers d'objets, repliés en boucle autour de l'observateur : on en croise sans fin.
 * Densité de spectacle (vue d'artiste) : la vraie ceinture de Kuiper est presque vide.
 */
import * as THREE from "three";
import { loadGen } from "./TextureLibrary.js";

const touch = () => matchMedia("(pointer: coarse)").matches;

function rockGeometry(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 0.8 + 0.2 * Math.sin(v.x * 3.1 + seed) * Math.cos(v.z * 2.7 - v.y * 1.9) + 0.14 * Math.sin(v.y * 5.3 + v.x * 4.1 + seed * 2);
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  // Normales à mi-chemin entre facettes et boule : des arêtes, sans l'aspect papier plié
  g.computeVertexNormals();
  const normal = g.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(normal, i).add(v.fromBufferAttribute(pos, i).normalize()).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/**
 * Une couche : chaque objet a une place fixe dans un cube répété ; le shader ramène la copie la plus proche.
 * uCam : position de l'observateur dans le repère du champ, déjà ramenée dans le cube (calcul en double).
 */
function makeLayer({ geometry, count, cell, flat, size, power, color, colors, shared, emissive = 0 }) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 });
  material.emissive = new THREE.Color(color).multiplyScalar(emissive);
  const uniforms = { uCam: { value: new THREE.Vector3() }, uCell: { value: new THREE.Vector3(cell, flat || cell, cell) }, ...shared };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aHome;
        uniform vec3 uCam, uCell, uClear, uOrigin;
        uniform float uClearR, uRing, uTime;
        uniform sampler2D uDensity;
        uniform vec2 uSpan;
        varying vec3 vLocal;`)
      .replace("#include <begin_vertex>", `
        vec3 rel = mod(aHome - uCam + uCell * 0.5, uCell) - uCell * 0.5;
        ${flat ? "rel.y = aHome.y - uOrigin.y;" : ""}
        // S'efface au bord du cube, pour qu'aucun objet n'apparaisse d'un coup
        float fade = 1.0 - smoothstep(0.32, 0.5, length(rel.xz) / uCell.x);
        fade *= smoothstep(uClearR * 0.8, uClearR * 1.4, length(rel - uClear));
        if (uRing > 0.5) {
          float r = length(uOrigin.xz + rel.xz);
          float u = (r - uSpan.x) / (uSpan.y - uSpan.x);
          float d = (u > 0.0 && u < 1.0) ? texture2D(uDensity, vec2(u, 0.5)).a : 0.0;
          // Les vides et les lacunes des anneaux restent vides
          fade *= step(fract(aHome.x * 17.31 + aHome.z * 5.77), d * d * 1.4);
        }
        // Chaque bloc tourne lentement sur lui-même
        float spin = uTime * (fract(aHome.z * 3.17) - 0.5) * 0.5;
        mat2 turn = mat2(cos(spin), -sin(spin), sin(spin), cos(spin));
        vec3 transformed = position;
        transformed.xy = turn * transformed.xy;
        vLocal = transformed;
        transformed *= fade;`)
      .replace("#include <project_vertex>", `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition.xyz += rel * fade;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vLocal;
        float cHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float cNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace("#include <map_fragment>", `
        // Texture de surface : taches de givre et creux sombres
        float grain = cNoise(vLocal * 3.0) * 0.55 + cNoise(vLocal * 8.0) * 0.3 + cNoise(vLocal * 21.0) * 0.15;
        diffuseColor.rgb *= 0.45 + grain * 1.1;`);
  };
  material.customProgramCacheKey = () => `champ-${flat ? 1 : 0}`;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const home = new Float32Array(count * 3);
  const matrix = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const zero = new THREE.Vector3();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const y = flat ? (Math.random() + Math.random() + Math.random() - 1.5) * flat * 0.4 : Math.random() * cell;
    home.set([Math.random() * cell, y, Math.random() * cell], i * 3);
    const s = size[0] + Math.pow(Math.random(), power) * (size[1] - size[0]);
    q.setFromEuler(euler.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    mesh.setMatrixAt(i, matrix.compose(zero, q, scale.set(s, s * (0.6 + Math.random() * 0.6), s)));
    if (colors) mesh.setColorAt(i, tint.set(colors[i % colors.length]).multiplyScalar(0.7 + Math.random() * 0.6));
  }
  geometry.setAttribute("aHome", new THREE.InstancedBufferAttribute(home, 3));
  mesh.frustumCulled = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

const wrap = (v, cell) => ((v % cell) + cell) % cell;
const local = new THREE.Vector3();
const inverse = new THREE.Quaternion();

function sharedUniforms(ring) {
  return {
    uClear: { value: new THREE.Vector3() }, uClearR: { value: 0 }, uOrigin: { value: new THREE.Vector3() },
    uRing: { value: ring ? 1 : 0 }, uTime: { value: 0 }, uDensity: { value: null }, uSpan: { value: new THREE.Vector2(0, 1) },
  };
}

/**
 * Blocs des anneaux de Saturne, dans le plan de l'équateur. À ajouter au repère de la planète.
 * Trois tailles : les gros au premier plan, la grenaille autour, les grains au loin.
 */
export function makeRingField(planet, inner, outer) {
  const shared = sharedUniforms(true);
  shared.uSpan.value.set(inner, outer);
  const group = new THREE.Group();
  const scale = touch() ? 0.45 : 1;
  const ice = 0xcfc6b4;
  const layers = [
    { geometry: rockGeometry(2, 1), count: 700, cell: 150, flat: 5, size: [0.2, 1.7], power: 6 },
    { geometry: rockGeometry(0, 4), count: 11000, cell: 150, flat: 4, size: [0.06, 0.45], power: 3 },
    { geometry: rockGeometry(0, 7), count: 16000, cell: 700, flat: 6, size: [0.25, 1.4], power: 3 },
  ].map((o) => makeLayer({ ...o, count: Math.round(o.count * scale), color: ice, colors: [0xffffff, 0xe9dcc4, 0xd9e2ea, 0xcdbb9e], shared, emissive: 0.1 }));
  group.add(...layers);
  const ready = loadGen("planets/saturn-ring").then((tex) => { shared.uDensity.value = tex; return tex; });
  group.userData.ready = ready;
  group.userData.update = (dt, camera) => {
    planet.updateWorldMatrix(true, false);
    local.copy(camera.position);
    planet.worldToLocal(local);
    const height = Math.abs(local.y);
    group.visible = Boolean(shared.uDensity.value) && height < 420;
    if (!group.visible) return;
    shared.uTime.value += dt;
    group.position.set(local.x, 0, local.z);
    shared.uOrigin.value.set(local.x, 0, local.z);
    layers.forEach((mesh, i) => {
      const { uCam, uCell } = mesh.userData.uniforms;
      uCam.value.set(wrap(local.x, uCell.value.x), 0, wrap(local.z, uCell.value.z));
      mesh.visible = height < (i === 2 ? 420 : 130);
    });
  };
  return group;
}

/**
 * Corps de Kuiper autour d'un monde visité. Unité du champ : le rayon de ce monde (d'où le même effet
 * autour d'Arrokoth et de Pluton). `center` : centre du monde, dans le repère de la scène.
 */
export function makeRockField() {
  const shared = sharedUniforms(false);
  const group = new THREE.Group();
  const scale = touch() ? 0.45 : 1;
  const colors = [0x9a6a55, 0xb8927a, 0x7f7a78, 0xc9c4bd, 0x6d4a3c];
  const layers = [
    { geometry: rockGeometry(2, 2), count: 380, cell: 26, size: [0.04, 0.34], power: 5 },
    { geometry: rockGeometry(0, 5), count: 5500, cell: 40, size: [0.025, 0.17], power: 4 },
    { geometry: rockGeometry(0, 8), count: 20000, cell: 110, size: [0.05, 0.24], power: 3 },
  ].map((o) => makeLayer({ ...o, count: Math.round(o.count * scale), color: 0xffffff, colors, shared, emissive: 0.07 }));
  group.add(...layers);
  group.userData.update = (dt, camera, center, radius) => {
    shared.uTime.value += dt;
    local.copy(camera.position).sub(center).divideScalar(radius);
    group.position.copy(camera.position);
    group.scale.setScalar(radius);
    shared.uClear.value.copy(local).negate();
    shared.uClearR.value = 2.6;
    layers.forEach((mesh) => {
      const { uCam, uCell } = mesh.userData.uniforms;
      uCam.value.set(wrap(local.x, uCell.value.x), wrap(local.y, uCell.value.y), wrap(local.z, uCell.value.z));
    });
  };
  return group;
}
