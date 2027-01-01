/**
 * Petits corps de la ceinture de Kuiper autour du monde visité (densité de spectacle : la vraie ceinture est vide).
 * Le champ se répète en boucle autour de la caméra. Aucun corps n'en touche un autre (places tirées avec un écart
 * minimal, dans des cubes emboîtés) ni ne touche un astre (sphères réservées, `bodies`).
 * De temps en temps, deux rochers se percutent pour de bon (Collision.js).
 * De loin, quelques facettes suffisent ; ceux qui grossissent à l'écran passent à une forme détaillée.
 */
import * as THREE from "three";
import { SHARDS, makeCollisions } from "./Collision.js";
import { RELIEF, loadRelief } from "./Relief.js";

const SHAPES = 4;
const MAX_BODIES = 6;
const NEAR = 0.016; // taille apparente (rayon / distance) à partir de laquelle un corps est détaillé
const CLOSE = 0.07;
// Roches rousses, brunes, grises ; quelques-unes couvertes de givre
const TINTS = [[0.34, 0.2, 0.14], [0.4, 0.28, 0.21], [0.24, 0.2, 0.18], [0.36, 0.34, 0.32], [0.27, 0.15, 0.11], [0.56, 0.57, 0.58]];

/** Tirage reproductible : le champ est le même à chaque visite. */
export function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Forme d'un éclat de collision : pans coupés, bosses et grands cratères. */
export function makeShape(seed, { cuts: nCuts = 9, depth = 0.24, holes = 5, rough = 1 } = {}) {
  const rnd = dice(seed);
  const direction = () => {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const c = Math.sqrt(1 - z * z);
    return [Math.cos(a) * c, Math.sin(a) * c, z];
  };
  const cuts = Array.from({ length: nCuts }, () => [direction(), 0.92 - depth + rnd() * depth]);
  const waves = Array.from({ length: 7 }, (_, i) => [direction().map((x) => x * (1.6 + i * 0.9)), rnd() * 6.28, (0.07 * rough) / (1 + i * 0.45)]);
  const craters = Array.from({ length: holes }, () => [direction(), 0.22 + rnd() * 0.33]);
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
  return (x, y, z) => {
    let r = 1;
    for (const [n, far] of cuts) {
      const c = dot(n, x, y, z);
      if (c < 0.3) continue;
      const d = far / c;
      const h = Math.max(0, 0.1 - Math.abs(r - d)) / 0.1;
      r = Math.min(r, d) - h * h * 0.025;
    }
    for (const [k, phase, size] of waves) r += Math.sin(dot(k, x, y, z) + phase) * size;
    for (const [n, size] of craters) {
      const u = Math.acos(Math.min(1, Math.max(-1, dot(n, x, y, z)))) / size;
      if (u < 2) r += size * (u < 1 ? (u * u - 1) * 0.3 + 0.06 * u * u : 0.06 * Math.exp(-(u - 1) * 4));
    }
    return r;
  };
}

export function makeGeometry(shape, detail) {
  const raw = new THREE.IcosahedronGeometry(1, detail).attributes.position;
  // Sommets partagés, pour un modelé continu
  const seen = new Map();
  const position = [];
  const index = [];
  for (let i = 0; i < raw.count; i++) {
    const x = raw.getX(i), y = raw.getY(i), z = raw.getZ(i);
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    if (!seen.has(key)) {
      seen.set(key, position.length / 3);
      const r = shape(x, y, z);
      position.push(x * r, y * r, z * r);
    }
    index.push(seen.get(key));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function makeMaterial(uniforms, close) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aHome, aScale;
        attribute float aSeed;
        uniform vec3 uCam;
        uniform float uCell, uTime;
        uniform vec4 uBodies[${MAX_BODIES}];
        varying vec3 vP, vN;
        varying float vSeed;
        varying mat3 vToView;`)
      .replace("#include <beginnormal_vertex>", `
        // Chaque corps bascule lentement sur lui-même, sa lumière avec lui
        float spin = uTime * (fract(aSeed * 7.31) - 0.5) * 0.35 + aSeed * 6.28;
        mat3 turn = mat3(cos(spin), sin(spin), 0.0, -sin(spin), cos(spin), 0.0, 0.0, 0.0, 1.0);
        vN = normalize(normal / aScale);
        vec3 objectNormal = turn * vN;`)
      .replace("#include <begin_vertex>", `
        float size = max(aScale.x, max(aScale.y, aScale.z));
        ${close ? "vec3 rel = aHome;" : "vec3 rel = mod(aHome - uCam + uCell * 0.5, uCell) - uCell * 0.5;"}
        float away = length(rel);
        float fade = 1.0 - smoothstep(0.4, 0.5, away / uCell);
        // Rien dans les astres ni à leur ras, et rien ne traverse la cabine
        for (int i = 0; i < ${MAX_BODIES}; i++) fade *= smoothstep(uBodies[i].w, uBodies[i].w * 1.2, length(rel - uBodies[i].xyz) - size);
        fade *= smoothstep(1.3, 2.8, away / size);
        ${close ? "" : `if (size > away * ${(NEAR * 1.01).toFixed(5)}) fade = 0.0;`}
        vP = position * aScale / size;
        vSeed = aSeed;
        vToView = normalMatrix * mat3(instanceMatrix) * turn;
        vec3 transformed = mat3(instanceMatrix) * (turn * (position * aScale)) * fade;`)
      .replace("#include <project_vertex>", `
        vec4 mvPosition = modelViewMatrix * vec4(transformed + rel, 1.0);
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${RELIEF}
        varying vec3 vP, vN;
        varying float vSeed;
        varying mat3 vToView;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 rockN = normalize(vN);
        vec3 w = axes(rockN);
        vec3 s1, s2;
        vec3 q = vP * 0.42 + vec3(vSeed * 3.7, vSeed * 9.1, vSeed * 5.3);
        vec2 big = relief(q, w, s1);
        vec2 small = relief(q * 2.9, w, s2);
        diffuseColor.rgb *= clamp(0.72 + big.x * 2.6 + small.x * 1.3 + (big.y - 0.5) * 0.35, 0.25, 1.9);
        // Givre au fond des creux, selon le corps
        float frost = smoothstep(0.1, 0.34, small.x * 1.4 + big.x + 0.5 - big.y) * smoothstep(0.35, 1.0, fract(vSeed * 13.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.63, 0.66), frost * 0.7);`)
      .replace("#include <normal_fragment_maps>", "normal = normalize(vToView * tilt(rockN, s1 * 0.85 + s2 * 0.5));")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * 0.02;");
  };
  material.customProgramCacheKey = () => `rochers-${close ? 1 : 0}`;
  return material;
}

/** Tirage des places : un corps trop près d'un autre, ou de sa copie dans le cube voisin, est retiré ailleurs. */
export class Grid {
  constructor(cell, box = 1.3) {
    this.cell = cell;
    this.n = Math.floor(cell / box);
    this.boxes = new Map();
  }

  key(x, y, z) {
    const n = this.n;
    const k = (v) => ((v % n) + n) % n;
    return (k(x) * n + k(y)) * n + k(z);
  }

  free(p, r) {
    const { cell, n } = this;
    const [x, y, z] = p.map((v) => Math.floor((((v % cell) + cell) % cell / cell) * n));
    const gap = (a, b) => { const d = Math.abs(a - b) % cell; return Math.min(d, cell - d); };
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      for (const o of this.boxes.get(this.key(x + i, y + j, z + k)) || []) {
        if (Math.hypot(gap(p[0], o[0]), gap(p[1], o[1]), gap(p[2], o[2])) < (r + o[3]) * 1.25) return false;
      }
    }
    return true;
  }

  add(p, r) {
    const key = this.key(...p.map((v) => Math.floor((v / this.cell) * this.n)));
    if (!this.boxes.has(key)) this.boxes.set(key, []);
    this.boxes.get(key).push([...p, r]);
  }
}

export const wrap = (v, cell) => ((v % cell) + cell) % cell;

export function instanced(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute("aHome", new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aScale", new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  mesh.frustumCulled = false;
  return mesh;
}

export const attributesOf = (mesh) => [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.attributes.aHome, mesh.geometry.attributes.aScale, mesh.geometry.attributes.aSeed];

/** Unité du champ : le rayon de l'astre visité, d'où le même effet autour d'Arrokoth et de Pluton. */
export function makeRockField() {
  const group = new THREE.Group();
  const common = {
    uRelief: { value: null }, uTime: { value: 0 },
    uBodies: { value: Array.from({ length: MAX_BODIES }, () => new THREE.Vector4(0, 0, 0, 0.001)) },
  };
  const layers = [];
  const pools = [];
  let collisions = null;

  function build() {
    const rnd = dice(44);
    const scale = matchMedia("(pointer: coarse)").matches ? 0.7 : 1;
    const shapes = Array.from({ length: SHAPES }, (_, i) => makeShape(11 + i * 7)).map((shape) => {
      const g = new THREE.IcosahedronGeometry(1, 12).attributes.position;
      let max = 0;
      for (let i = 0; i < g.count; i++) max = Math.max(max, shape(g.getX(i), g.getY(i), g.getZ(i)));
      return (x, y, z) => shape(x, y, z) / max;
    });
    // Les cubes s'emboîtent (26, 52, 104) : d'une couche à l'autre aussi, les écarts sont garantis partout
    const grids = [];
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const matrix = new THREE.Matrix4();
    for (const { count, cell, size, power, detail } of [
      { count: 420, cell: 26, size: [0.05, 0.36], power: 4, detail: 1 },
      { count: 10000, cell: 52, size: [0.025, 0.17], power: 4, detail: 0 },
      { count: 23000, cell: 104, size: [0.05, 0.26], power: 3, detail: 0 },
    ]) {
      const grid = new Grid(cell);
      grids.push(grid);
      const uniforms = { ...common, uCam: { value: new THREE.Vector3() }, uCell: { value: cell } };
      const material = makeMaterial(uniforms, false);
      const each = Math.round((count * scale) / SHAPES);
      shapes.forEach((shape, kind) => {
        const mesh = instanced(makeGeometry(shape, detail), material, each);
        const { aHome, aScale, aSeed } = mesh.geometry.attributes;
        for (let i = 0; i < each; i++) {
          const s = size[0] + Math.pow(rnd(), power) * (size[1] - size[0]);
          let p;
          let tries = 0;
          do p = [rnd() * cell, rnd() * cell, rnd() * cell];
          while (++tries < 40 && !grids.every((g) => g.free(p, s)));
          grid.add(p, s);
          aHome.array.set(p, i * 3);
          aScale.array.set([s, s * (0.62 + rnd() * 0.38), s * (0.55 + rnd() * 0.45)], i * 3);
          aSeed.array[i] = rnd();
          mesh.setMatrixAt(i, matrix.makeRotationFromQuaternion(q.setFromEuler(euler.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28))));
          const tint = TINTS[Math.floor(Math.pow(rnd(), 1.15) * TINTS.length)];
          const shade = 0.75 + rnd() * 0.55;
          mesh.instanceColor.array.set(tint.map((c) => c * shade), i * 3);
        }
        group.add(mesh);
        layers.push({ mesh, kind, cell, uniforms });
      });
    }
    const near = makeMaterial({ ...common, uCam: { value: new THREE.Vector3() }, uCell: { value: 1e6 } }, true);
    shapes.forEach((shape) => {
      pools.push([[3, 500], [14, 60]].map(([detail, max]) => {
        const mesh = instanced(makeGeometry(shape, detail), near, max);
        attributesOf(mesh).forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
        group.add(mesh);
        return mesh;
      }));
    });
    const [big, small] = [[14, 2], [3, SHARDS]].map(([detail, count], i) => instanced(makeGeometry(shapes[i + 1], detail), near, count));
    collisions = makeCollisions({ group, big, small, tints: TINTS, clearance });
  }

  /** Espace libre autour d'un point (repère du champ), tous rochers confondus. */
  function clearance(p) {
    let min = Infinity;
    for (const { mesh, cell } of layers) {
      const home = mesh.geometry.attributes.aHome.array;
      const size = mesh.geometry.attributes.aScale.array;
      const half = cell / 2;
      for (let i = 0; i < mesh.count; i++) {
        const x = wrap(home[i * 3] - p.x + half, cell) - half;
        if (x > min || -x > min) continue;
        const y = wrap(home[i * 3 + 1] - p.y + half, cell) - half;
        const z = wrap(home[i * 3 + 2] - p.z + half, cell) - half;
        min = Math.min(min, Math.sqrt(x * x + y * y + z * z) - size[i * 3]);
      }
    }
    return min;
  }

  function sortNear() {
    pools.flat().forEach((mesh) => { mesh.count = 0; });
    for (const { mesh, kind, cell, uniforms } of layers) {
      const cam = uniforms.uCam.value;
      const home = mesh.geometry.attributes.aHome.array;
      const size = mesh.geometry.attributes.aScale.array; // x : la plus grande dimension
      const half = cell / 2;
      for (let i = 0; i < mesh.count; i++) {
        const x = wrap(home[i * 3] - cam.x + half, cell) - half;
        const y = wrap(home[i * 3 + 1] - cam.y + half, cell) - half;
        const z = wrap(home[i * 3 + 2] - cam.z + half, cell) - half;
        const s = size[i * 3];
        const away = s / Math.sqrt(x * x + y * y + z * z);
        if (away < NEAR) continue;
        let pool = pools[kind][away > CLOSE ? 1 : 0];
        if (pool.count === pool.instanceMatrix.count) pool = pools[kind][0];
        const k = pool.count;
        if (k === pool.instanceMatrix.count) continue;
        pool.count += 1;
        pool.instanceMatrix.array.set(mesh.instanceMatrix.array.subarray(i * 16, i * 16 + 16), k * 16);
        pool.instanceColor.array.set(mesh.instanceColor.array.subarray(i * 3, i * 3 + 3), k * 3);
        pool.geometry.attributes.aScale.array.set(size.subarray(i * 3, i * 3 + 3), k * 3);
        pool.geometry.attributes.aSeed.array[k] = mesh.geometry.attributes.aSeed.array[i];
        pool.geometry.attributes.aHome.array.set([x, y, z], k * 3);
      }
    }
    pools.flat().forEach((mesh) => attributesOf(mesh).forEach((a) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, mesh.count * a.itemSize);
      a.needsUpdate = true;
    }));
  }

  const local = new THREE.Vector3();
  group.userData = {
    layers, pools,
    /** À appeler au départ du voyage : formes, places et relief sont prêts avant d'arriver. */
    prepare() {
      if (layers.length) return;
      build();
      const dress = (left) => loadRelief().then((tex) => {
        common.uRelief.value = tex;
        if (!tex && left) setTimeout(dress, 3000, left - 1);
      });
      group.userData.ready = dress(5);
    },
    /** bodies : [{ position, radius }] dans le repère de la scène, l'astre visité compris. */
    update(dt, camera, center, radius, bodies, calm) {
      group.userData.prepare();
      group.visible = Boolean(common.uRelief.value);
      common.uTime.value += dt;
      local.copy(camera.position).sub(center).divideScalar(radius);
      group.position.copy(camera.position);
      group.scale.setScalar(radius);
      common.uBodies.value.forEach((v, i) => {
        const body = bodies[i];
        if (!body) { v.set(0, 0, 1e6, 0.001); return; }
        const r = body.radius / radius;
        v.set((body.position.x - camera.position.x) / radius, (body.position.y - camera.position.y) / radius, (body.position.z - camera.position.z) / radius, r * 1.3 + 0.1);
      });
      for (const { uniforms, cell } of layers) uniforms.uCam.value.set(wrap(local.x, cell), wrap(local.y, cell), wrap(local.z, cell));
      sortNear();
      collisions.update(dt, camera, local, bodies.map((b) => ({ at: b.position.clone().sub(center).divideScalar(radius), r: b.radius / radius })), calm && group.visible);
    },
    get collisions() { return collisions; },
  };
  return group;
}
