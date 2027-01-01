/**
 * Blocs de glace des anneaux de Saturne, vus de tout près (échelle de spectacle).
 * Le champ se répète en boucle autour de la caméra, dans le plan de l'équateur. Aucun bloc n'en touche un autre.
 * Il vit : il défile sur son orbite, une onde le soulève, les blocs tournent et scintillent, des cristaux flottent.
 * La glace laisse passer la lumière : bleutée à contre-jour, dorée du côté de Saturne.
 */
import * as THREE from "three";
import { attributesOf, dice, instanced, makeGeometry, makeShape, wrap } from "./Rochers.js";
import { RELIEF, loadRelief } from "./Relief.js";
import { loadGen } from "./TextureLibrary.js";

const SHAPES = 4;
const NEAR = 0.018; // taille apparente à partir de laquelle un bloc est détaillé
const CLOSE = 0.08;
const AHEAD = 1.6; // vitesse de défilement, en unités par seconde
const GIANT = 4.2;

/** Places déjà prises dans un carré répété : le champ est plat, deux dimensions suffisent pour chercher les voisins. */
class Flat {
  constructor(cell, box) {
    this.cell = cell;
    this.n = Math.floor(cell / box);
    this.boxes = Array.from({ length: this.n * this.n }, () => []);
  }

  free(x, y, z, r) {
    const { cell, n, boxes } = this;
    x %= cell;
    z %= cell;
    const bx = Math.floor((x / cell) * n);
    const bz = Math.floor((z / cell) * n);
    for (let i = n - 1; i <= n + 1; i++) for (let j = n - 1; j <= n + 1; j++) {
      const box = boxes[((bx + i) % n) * n + ((bz + j) % n)];
      for (let k = 0; k < box.length; k += 4) {
        const dy = y - box[k + 1];
        let dx = Math.abs(x - box[k]);
        let dz = Math.abs(z - box[k + 2]);
        if (dx > cell / 2) dx = cell - dx;
        if (dz > cell / 2) dz = cell - dz;
        const far = (r + box[k + 3]) * 1.25;
        if (dx * dx + dy * dy + dz * dz < far * far) return false;
      }
    }
    return true;
  }

  add(x, y, z, r) {
    const { cell, n } = this;
    this.boxes[Math.floor((x / cell) * n) * n + Math.floor((z / cell) * n)].push(x, y, z, r);
  }
}

// Place d'un bloc dans l'anneau : commun aux blocs et aux cristaux
const PLACE = /* glsl */ `
  uniform vec3 uOrigin;
  uniform float uTime;
  uniform sampler2D uDensity;
  uniform vec2 uSpan;
  float ringDensity(vec2 p) {
    float u = (length(p) - uSpan.x) / (uSpan.y - uSpan.x);
    return (u > 0.0 && u < 1.0) ? texture2D(uDensity, vec2(u, 0.5)).a : 0.0;
  }
  // Onde de flexion : elle part du bord et soulève doucement tout le monde
  float swell(vec2 p) {
    float r = length(p);
    return sin(r * 0.085 - uTime * 0.55) * 1.0 + sin(r * 0.031 + p.x * 0.02 + uTime * 0.3) * 0.8;
  }
  // Les blocs s'écartent du vaisseau au lieu de traverser la cabine
  // (bulle étirée de la caméra au vaisseau, aplatie comme lui ; uShip : vaisseau vu de la caméra)
  uniform vec4 uShip;
  float melt; // juste devant le vaisseau, la glace fond au lieu de s'entasser sur les côtés
  vec3 aside(vec3 rel) {
    float t = clamp(dot(rel, uShip.xyz) / max(dot(uShip.xyz, uShip.xyz), 0.001), 0.0, 1.0);
    vec3 m = vec3(1.0, 1.0 + 1.2 * t * step(5.0, uShip.w), 1.0);
    vec3 a = (rel - uShip.xyz * t) * m;
    float d = length(a);
    melt = mix(1.0, smoothstep(6.0, 17.0, d), smoothstep(0.1, 0.5, t));
    float r = mix(4.5, uShip.w, t);
    return uShip.xyz * t + a * sqrt(d * d + r * r) / max(d, 0.01) / m;
  }`;

function makeIce(uniforms, close) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aHome, aScale;
        attribute float aSeed;
        uniform vec3 uCam;
        uniform float uCell, uLift;
        ${PLACE}
        varying vec3 vP, vN, vRing;
        varying float vSeed;
        varying mat3 vToView;`)
      .replace("#include <beginnormal_vertex>", `
        float spin = uTime * (fract(aSeed * 7.31) - 0.5) * 0.4 + aSeed * 6.28;
        mat3 turn = mat3(cos(spin), sin(spin), 0.0, -sin(spin), cos(spin), 0.0, 0.0, 0.0, 1.0);
        vN = normalize(normal / aScale);
        vec3 objectNormal = turn * vN;`)
      .replace("#include <begin_vertex>", `
        float size = max(aScale.x, max(aScale.y, aScale.z));
        vec3 rel = aHome;
        ${close ? "" : "rel.xz = mod(aHome.xz - uCam.xz + uCell * 0.5, uCell) - uCell * 0.5; rel.y -= uOrigin.y;"}
        float away = length(rel);
        float fade = 1.0 - smoothstep(0.38, 0.5, length(rel.xz) / uCell);
        float dens = ringDensity(uOrigin.xz + rel.xz);
        fade *= step(fract(aSeed * 17.31), dens * dens * 1.5);
        ${close ? "" : `if (size > away * ${(NEAR * 1.01).toFixed(5)}) fade = 0.0;`}
        fade *= uLift;
        vRing = uOrigin + rel;
        rel.y += swell(vRing.xz);
        rel = aside(rel);
        fade *= melt;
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
        uniform vec3 uSunView, uSunLocal, uSaturnView;
        uniform float uBall;
        varying vec3 vP, vN, vRing;
        varying float vSeed;
        varying mat3 vToView;
        float iHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float iNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(iHash(i), iHash(i + vec3(1,0,0)), f.x), mix(iHash(i + vec3(0,1,0)), iHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(iHash(i + vec3(0,0,1)), iHash(i + vec3(1,0,1)), f.x), mix(iHash(i + vec3(0,1,1)), iHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 iceN = normalize(vN);
        vec3 w = axes(iceN);
        vec3 s1, s2;
        vec3 q = vP * 0.3 + vec3(vSeed * 3.7, vSeed * 9.1, vSeed * 5.3);
        vec2 big = relief(q, w, s1);
        vec2 small = relief(q * 3.7, w, s2);
        vec3 k = vP * 1.5 + vSeed * 40.0;
        // Glace vive, bleue et lisse, sous une croûte de neige
        float bare = smoothstep(0.44, 0.66, iNoise(k) * 0.65 + iNoise(k * 2.7) * 0.35 + (fract(vSeed * 5.17) - 0.5) * 0.3);
        // Fractures prises dans la glace
        float crack = pow(1.0 - abs(iNoise(k * 1.9 + 7.0) * 2.0 - 1.0), 16.0) + 0.6 * pow(1.0 - abs(iNoise(k * 4.1) * 2.0 - 1.0), 18.0);
        vec3 snow = diffuseColor.rgb * clamp(0.84 + big.x * 0.7 + small.x * 0.7, 0.45, 1.15);
        vec3 blue = vec3(0.3, 0.55, 0.72) * (0.75 + small.x * 0.8);
        diffuseColor.rgb = mix(snow, blue, bare * 0.72) + vec3(0.5, 0.62, 0.68) * crack * bare * 0.5;
        // Ombre de Saturne sur les anneaux
        float along = dot(vRing, uSunLocal);
        float shade = along > 0.0 ? 1.0 : smoothstep(uBall * 0.97, uBall * 1.03, length(vRing - uSunLocal * along));
        // Les blocs du dessous reçoivent moins de lumière
        float deep = mix(0.5, 1.0, smoothstep(-3.0, 2.5, vRing.y));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.85, 0.24, bare);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(vToView * tilt(iceN, s1 * 0.5 + s2 * mix(0.5, 0.2, bare)));")
      .replace("#include <emissivemap_fragment>", `
        vec3 toEye = normalize(vViewPosition);
        float facing = abs(dot(normal, toEye));
        float nl = dot(normal, uSunView);
        // Lumière qui traverse : les bords minces s'allument quand on regarde vers le Soleil
        float through = pow(max(dot(-toEye, uSunView), 0.0), 2.5);
        vec3 glow = mix(vec3(0.5, 0.78, 1.0), vec3(0.16, 0.58, 0.85), bare) * through * (0.2 + 1.9 * pow(1.0 - facing, 2.0));
        // Diffusion sous la surface : l'ombre de la glace reste bleue
        glow += vec3(0.1, 0.24, 0.36) * (max((nl + 0.7) / 1.7, 0.0) - max(nl, 0.0)) * 0.75;
        ${close ? `
        // Paillettes : de minuscules facettes qui s'allument tour à tour en tournant
        vec3 cell = vP * 26.0;
        float h = iHash(floor(cell) + floor(vSeed * 90.0));
        vec3 facet = normalize(normal + (vec3(h, fract(h * 57.3), fract(h * 91.7)) - 0.5) * 1.5);
        float glint = pow(max(dot(facet, normalize(toEye + uSunView)), 0.0), 220.0) * smoothstep(0.5, 0.1, length(fract(cell) - 0.5));
        glow += vec3(1.0, 0.98, 0.94) * glint * 5.0 * step(-0.1, nl);` : ""}
        totalEmissiveRadiance += glow * shade * deep;
        // Clair de Saturne, doré
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.68, 0.36) * max(dot(normal, uSaturnView) * 0.8 + 0.2, 0.0) * 0.2;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= shade * deep;
        reflectedLight.directSpecular *= shade * deep * 1.6;
        reflectedLight.indirectDiffuse *= 0.6 * deep;`);
  };
  material.customProgramCacheKey = () => `glaces-${close ? 1 : 0}`;
  return material;
}

/** Cristaux en suspension, qui s'allument face au Soleil. */
function makeCrystals(common, count) {
  const cell = 70;
  const g = new THREE.BufferGeometry();
  const home = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    home.set([Math.random() * cell, (Math.random() + Math.random() - 1) * 13 + 1, Math.random() * cell], i * 3);
    seed[i] = Math.random();
  }
  g.setAttribute("position", new THREE.BufferAttribute(home, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const uniforms = { ...common, uCam: { value: new THREE.Vector3() }, uCell: { value: cell }, uPixels: { value: 800 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform vec3 uCam, uSunView;
      uniform float uCell, uPixels;
      varying float vGlow;
      ${PLACE}
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.21 + aSeed * 40.0) * 0.6;
        p.y += sin(uTime * 0.17 + aSeed * 90.0) * 0.5;
        vec3 rel = p;
        rel.xz = mod(p.xz - uCam.xz + uCell * 0.5, uCell) - uCell * 0.5;
        rel.y += swell(uOrigin.xz + rel.xz) - uOrigin.y;
        vec4 mv = modelViewMatrix * vec4(rel, 1.0);
        gl_Position = projectionMatrix * mv;
        float flash = pow(abs(sin(uTime * (0.5 + aSeed * 1.3) + aSeed * 70.0)), 24.0);
        float toward = pow(max(dot(normalize(mv.xyz), uSunView), 0.0), 3.0);
        vGlow = (0.1 + flash * 1.3) * (0.3 + 1.6 * toward) * ringDensity(uOrigin.xz + rel.xz)
          * (1.0 - smoothstep(0.3, 0.5, length(rel.xz) / uCell)) * smoothstep(1.0, 3.5, length(rel));
        gl_PointSize = clamp((0.026 + 0.07 * pow(fract(aSeed * 9.7), 4.0)) * (1.0 + flash) * uPixels / -mv.z, 1.0, 14.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.82, 0.93, 1.0) * vGlow * 2.2 * (exp(-d * d * 5.0) - 0.006), 1.0);
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.userData = { cell, uniforms };
  return points;
}

/** Le champ de Saturne, partagé entre la visite guidée et le vol libre. */
export function ringFieldOf(planet) {
  if (!planet.ringField) {
    const { inner_radius_km, outer_radius_km } = planet.data.features.rings;
    planet.ringField = makeRingField(planet.mesh, planet.scales.radius(inner_radius_km), planet.scales.radius(outer_radius_km), planet.visualRadius);
    planet.ringField.visible = false;
    planet.mesh.add(planet.ringField);
  }
  return planet.ringField;
}

/** planet : repère de la planète ; inner, outer : bords des anneaux ; ball : rayon de Saturne. */
function makeRingField(planet, inner, outer, ball) {
  const group = new THREE.Group();
  const common = {
    uRelief: { value: null }, uTime: { value: 0 }, uDensity: { value: null }, uSpan: { value: new THREE.Vector2(inner, outer) },
    uOrigin: { value: new THREE.Vector3() }, uBall: { value: ball }, uShip: { value: new THREE.Vector4(0, 0, 0, 4.5) },
    uSunView: { value: new THREE.Vector3() }, uSunLocal: { value: new THREE.Vector3() }, uSaturnView: { value: new THREE.Vector3() },
  };
  const coarse = matchMedia("(pointer: coarse)").matches;
  const rnd = dice(7);
  const shapes = Array.from({ length: SHAPES }, (_, i) => makeShape(31 + i * 5, { cuts: 15, depth: 0.34, holes: 2, rough: 0.6 })).map((shape) => {
    const g = new THREE.IcosahedronGeometry(1, 8).attributes.position;
    let max = 0;
    for (let i = 0; i < g.count; i++) max = Math.max(max, shape(g.getX(i), g.getY(i), g.getZ(i)));
    return (x, y, z) => shape(x, y, z) / (max * 1.01);
  });
  const layers = [];
  const grids = [];
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const matrix = new THREE.Matrix4();
  // Cubes emboîtés (150, 300, 600) : les écarts sont garantis d'une couche à l'autre
  for (const { count, cell, size, power, detail, flat } of [
    { count: 280, cell: 150, size: [0.7, GIANT], power: 3.2, detail: 1, flat: 2.2 },
    { count: 15000, cell: 150, size: [0.05, 0.5], power: 3, detail: 0, flat: 3.4 },
    { count: 17000, cell: 300, size: [0.15, 1], power: 4, detail: 0, flat: 3 },
    { count: 32000, cell: 600, size: [0.3, 1.5], power: 3, detail: 0, flat: 3 },
  ]) {
    // Les gros sont rangés à part : les petits ne cherchent leurs voisins que tout près
    const giants = size[1] === GIANT;
    const grid = new Flat(cell, giants ? GIANT * 2.5 : (size[1] + 1.5) * 1.27);
    grids.push(grid);
    const uniforms = { ...common, uCam: { value: new THREE.Vector3() }, uCell: { value: cell }, uLift: { value: 1 } };
    const material = makeIce(uniforms, false);
    const each = Math.round((count * (coarse ? (cell > 150 ? 0.45 : 0.7) : 1)) / SHAPES);
    shapes.forEach((shape, kind) => {
      const mesh = instanced(makeGeometry(shape, detail), material, each);
      const { aHome, aScale, aSeed } = mesh.geometry.attributes;
      for (let i = 0; i < each; i++) {
        const s = size[0] + Math.pow(rnd(), power) * (size[1] - size[0]);
        let p;
        let tries = 0;
        // La gravité des blocs les rassemble en traînées obliques
        do {
          p = [rnd() * cell, (rnd() + rnd() - 1) * flat, rnd() * cell];
          const wake = 0.5 + 0.5 * Math.sin(((p[0] * 6 + p[2] * 2) / 150) * Math.PI * 2 + 1.4 * Math.sin((p[2] * 2 * Math.PI * 3) / 150));
          if (rnd() > 0.25 + 0.75 * wake) continue;
          if (grids.every((g) => g.free(p[0], p[1], p[2], s))) break;
        } while (++tries < 60);
        if (tries === 60) continue;
        grid.add(p[0], p[1], p[2], s);
        aHome.array.set(p, i * 3);
        aScale.array.set([s, s * (0.6 + rnd() * 0.4), s * (0.55 + rnd() * 0.45)], i * 3);
        aSeed.array[i] = rnd();
        mesh.setMatrixAt(i, matrix.makeRotationFromQuaternion(q.setFromEuler(euler.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28))));
        const dusty = Math.pow(rnd(), 3);
        const shade = 0.8 + rnd() * 0.2;
        mesh.instanceColor.array.set([0.9 - dusty * 0.1, 0.93 - dusty * 0.24, 0.97 - dusty * 0.42].map((c) => c * shade), i * 3);
      }
      group.add(mesh);
      layers.push({ mesh, kind, cell, uniforms, tall: cell === 600 ? 420 : 160 });
    });
  }
  const near = makeIce({ ...common, uCam: { value: new THREE.Vector3() }, uCell: { value: 1e6 }, uLift: { value: 1 } }, true);
  const pools = shapes.map((shape) => [[3, 420], [14, 36]].map(([detail, max]) => {
    const mesh = instanced(makeGeometry(shape, detail), near, max);
    attributesOf(mesh).forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    group.add(mesh);
    return mesh;
  }));
  const crystals = makeCrystals(common, coarse ? 3500 : 7000);
  group.add(crystals);

  // Les blocs qui grossissent à l'écran passent à une forme détaillée
  function sortNear(height) {
    pools.flat().forEach((mesh) => { mesh.count = 0; });
    for (const { mesh, kind, cell, uniforms } of layers) {
      const cam = uniforms.uCam.value;
      const home = mesh.geometry.attributes.aHome.array;
      const size = mesh.geometry.attributes.aScale.array;
      const half = cell / 2;
      for (let i = 0; i < mesh.count; i++) {
        const s = size[i * 3];
        const reach = s / NEAR;
        const x = wrap(home[i * 3] - cam.x + half, cell) - half;
        if (x > reach || -x > reach) continue;
        const y = home[i * 3 + 1] - height;
        const z = wrap(home[i * 3 + 2] - cam.z + half, cell) - half;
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
  const drift = new THREE.Vector2();
  const inverse = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const ready = Promise.all([
    loadGen("planets/saturn-ring").then((tex) => { common.uDensity.value = tex; }),
    loadRelief().then((tex) => { common.uRelief.value = tex; }),
  ]);
  group.userData = {
    ready, layers, pools,
    /** ship : vaisseau vu de la caméra, dans le repère de la planète ; null s'il n'est pas à l'image. */
    shield(ship) { ship ? common.uShip.value.set(ship.x, ship.y, ship.z, 14.5) : common.uShip.value.set(0, 0, 0, 4.5); },
    update(dt, camera, pixels) {
      planet.updateWorldMatrix(true, false);
      planet.worldToLocal(local.copy(camera.position));
      const height = Math.abs(local.y);
      group.visible = Boolean(common.uDensity.value && common.uRelief.value) && height < 420;
      if (!group.visible) return;
      common.uTime.value += dt;
      group.position.copy(local);
      common.uOrigin.value.copy(local);
      // Tout défile sur la même orbite, le long de l'anneau
      const r = Math.hypot(local.x, local.z) || 1;
      drift.x += (local.z / r) * AHEAD * dt;
      drift.y -= (local.x / r) * AHEAD * dt;
      const { uSunView, uSunLocal, uSaturnView } = common;
      uSunLocal.value.setFromMatrixPosition(planet.matrixWorld).negate().normalize().transformDirection(inverse.copy(planet.matrixWorld).invert());
      uSunView.value.copy(camera.position).negate().normalize().transformDirection(camera.matrixWorldInverse);
      uSaturnView.value.copy(v.setFromMatrixPosition(planet.matrixWorld).sub(camera.position)).normalize().transformDirection(camera.matrixWorldInverse);
      for (const { mesh, cell, uniforms, tall } of layers) {
        uniforms.uCam.value.set(wrap(local.x + drift.x, cell), 0, wrap(local.z + drift.y, cell));
        uniforms.uLift.value = 1 - THREE.MathUtils.smoothstep(height, tall * 0.6, tall);
        mesh.visible = height < tall;
      }
      const { cell, uniforms } = crystals.userData;
      uniforms.uCam.value.set(wrap(local.x + drift.x * 1.15, cell), 0, wrap(local.z + drift.y * 1.15, cell));
      uniforms.uPixels.value = pixels / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      crystals.visible = height < 60;
      sortNear(local.y);
    },
  };
  return group;
}
