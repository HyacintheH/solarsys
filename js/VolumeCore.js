/**
 * Moteur commun des objets en volume : le regard traverse une boîte point par point
 * (lancer de rayons), en petit, puis le résultat est posé dans la scène. Le vaisseau,
 * opaque, reste net devant. Trois qualités : complète, légère, puis abandon (chaque
 * objet reprend alors son ancien rendu) si l'appareil ne suit pas.
 */
import * as THREE from "three";
import { settings } from "./Settings.js";

const LEVELS = {
  high: { steps: 96, pixels: 900000, detail: true },
  light: { steps: 44, pixels: 170000, detail: false },
};
const SLOW = 30; // ms par image au-delà desquelles on descend d'un cran

/** ?nebula=high|light|off force une qualité (essais) et coupe l'adaptation. */
const asked = new URLSearchParams(window.location.search).get("nebula");
const forced = asked === "off" || LEVELS[asked] ? asked : null;
let level = forced || (
  settings.quality === "light" || window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4
    ? "light" : "high");

export const volumesOn = () => level !== "off";

const live = new Set(); // volumes en place, prévenus quand la qualité change
const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
const start = performance.now();
let last = 0;
let average = 0;
let frames = -60; // les premières images, où tout se prépare, ne comptent pas

// Mesure la cadence réelle et baisse la qualité si besoin, sans jamais remonter (pas de va-et-vient)
function watchSpeed(now) {
  const ms = now - last;
  if (forced || ms < 4) return; // deuxième volume de la même image
  last = now;
  // Onglet en pause, volumes hors champ, chargement ou saut : la mesure ne vaudrait rien
  if (ms > 500 || document.body.classList.contains("hyperspace")) { frames = -60; return; }
  if (++frames <= 0) return;
  average = frames > 1 ? average + (ms - average) * 0.08 : ms;
  if (frames < 60 || average < SLOW) return;
  frames = -60;
  level = level === "high" ? "light" : "off";
  if (level === "light") live.forEach((v) => v.applyLevel());
  else queueMicrotask(() => { [...live].forEach((v) => v.giveUp()); }); // pas pendant le rendu en cours
}

// Bruit 3D qui se répète sans couture. R : nuages doux ; V : filaments
let noiseTexture = null;
function noise3D() {
  if (noiseTexture) return noiseTexture;
  const n = 48;
  const field = new Float32Array(n * n * n);
  const ridge = new Float32Array(n * n * n);
  [[4, 0.5], [8, 0.27], [16, 0.15], [24, 0.08]].forEach(([cells, amp]) => {
    const grid = Float32Array.from({ length: cells ** 3 }, Math.random);
    const axis = [...Array(n)].map((_, i) => {
      const p = (i / n) * cells;
      const a = Math.floor(p);
      const f = p - a;
      return [a, (a + 1) % cells, f * f * (3 - 2 * f)];
    });
    let k = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
      const [x0, x1, fx] = axis[x];
      const [y0, y1, fy] = axis[y];
      const [z0, z1, fz] = axis[z];
      const row = (yy, zz) => {
        const o = (zz * cells + yy) * cells;
        return grid[o + x0] + (grid[o + x1] - grid[o + x0]) * fx;
      };
      const a = row(y0, z0) + (row(y1, z0) - row(y0, z0)) * fy;
      const b = row(y0, z1) + (row(y1, z1) - row(y0, z1)) * fy;
      const v = a + (b - a) * fz;
      field[k] += v * amp;
      ridge[k] += (1 - Math.abs(2 * v - 1)) * amp;
    }
  });
  const data = new Uint8Array(n * n * n * 2);
  field.forEach((v, i) => {
    data[i * 2] = Math.max(0, Math.min(1, (v - 0.5) * 1.8 + 0.5)) * 255;
    data[i * 2 + 1] = Math.max(0, Math.min(1, ridge[i])) * 255;
  });
  noiseTexture = new THREE.Data3DTexture(data, n, n, n);
  noiseTexture.format = THREE.RGFormat;
  noiseTexture.minFilter = noiseTexture.magFilter = THREE.LinearFilter;
  noiseTexture.wrapS = noiseTexture.wrapT = noiseTexture.wrapR = THREE.RepeatWrapping;
  noiseTexture.unpackAlignment = 1;
  noiseTexture.needsUpdate = true;
  return noiseTexture;
}

const VERTEX = /* glsl */ `
  out vec3 vLocal;
  void main(){ vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const fragment = (march) => /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  uniform sampler3D uNoise;
  uniform vec3 uCam, uHalf;
  uniform float uTime;
  in vec3 vLocal;
  out vec4 outColor;
  // Bruit lu de biais : ses répétitions ne s'alignent pas avec le regard
  const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
  vec2 noise(vec3 p){ return texture(uNoise, TURN * p).rg; }
  ${march}
  void main(){
    vec3 rd = normalize(vLocal - uCam);
    vec3 inv = 1.0 / rd;
    vec3 a = (-uHalf - uCam) * inv, b = (uHalf - uCam) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    float t = max(max(lo.x, lo.y), max(lo.z, 0.0));
    float end = min(hi.x, min(hi.y, hi.z));
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    outColor = end > t ? march(rd, t, end, dither) : vec4(0.0);
  }`;

const COMPOSE = /* glsl */ `
  // Petit flou en croix : efface le grain du lancer de rayons
  uniform sampler2D tGas; uniform vec2 uSize; out vec4 outColor;
  void main(){
    vec2 uv = gl_FragCoord.xy / uSize, px = 0.4 / vec2(textureSize(tGas, 0));
    outColor = 0.25 * (texture(tGas, uv + px) + texture(tGas, uv - px) + texture(tGas, uv + vec2(px.x, -px.y)) + texture(tGas, uv + vec2(-px.x, px.y)));
  }`;

/**
 * `half` : demi-tailles de la boîte (largeur de l'objet = 1). `march` : code GLSL de
 * `vec4 march(vec3 rd, float t, float end, float dither)`, couleur prémultipliée ; STEPS et,
 * en qualité complète, DETAIL y sont définis. `stepScale` : pas supplémentaires par qualité. `onGiveUp` : l'appareil ne suit pas, l'objet s'est retiré.
 */
export function createVolume({ half, width, march, uniforms = {}, defines = {}, textures = [], stepScale = {}, onGiveUp, onFrame }) {
  const uCam = { value: new THREE.Vector3() };
  const box = new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2);
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { ...uniforms, uCam, uHalf: { value: half }, uNoise: { value: noise3D() }, uTime: { value: 0 } },
    vertexShader: VERTEX,
    fragmentShader: fragment(march),
  });
  const applyLevel = () => {
    material.defines = { ...defines, STEPS: Math.round(LEVELS[level].steps * (stepScale[level] || 1)), ...(LEVELS[level].detail ? { DETAIL: "" } : {}) };
    material.needsUpdate = true;
  };
  if (!volumesOn()) throw new Error("volumes désactivés"); // la qualité a pu tomber pendant le chargement
  applyLevel();

  const lowScene = new THREE.Scene();
  const lowMesh = new THREE.Mesh(box, material);
  lowMesh.frustumCulled = lowMesh.matrixAutoUpdate = false;
  lowScene.add(lowMesh);

  const mesh = new THREE.Mesh(box, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { tGas: { value: target.texture }, uSize: { value: new THREE.Vector2() } },
    vertexShader: "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: COMPOSE,
  }));
  mesh.renderOrder = 1; // après les étoiles du fond, que la matière dense cache
  const object = new THREE.Group();
  object.add(mesh);
  object.scale.setScalar(width);

  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const inverse = new THREE.Matrix4();

  mesh.onBeforeRender = (renderer, scene, camera) => {
    const now = performance.now();
    watchSpeed(now);
    if (!volumesOn()) return;
    const current = renderer.getRenderTarget();
    if (current) size.set(current.width, current.height);
    else renderer.getDrawingBufferSize(size);
    mesh.material.uniforms.uSize.value.copy(size);
    const scale = Math.min(1, Math.sqrt(LEVELS[level].pixels / (size.x * size.y)));
    const w = Math.max(1, Math.round(size.x * scale));
    const h = Math.max(1, Math.round(size.y * scale));
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    inverse.copy(mesh.matrixWorld).invert();
    uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
    lowMesh.matrix.copy(mesh.matrixWorld);
    material.uniforms.uTime.value = (now - start) / 1000;
    onFrame?.({ camera, height: size.y, mesh });

    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(lowScene, camera);
    renderer.autoClear = autoClear;
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(current);
  };

  live.add({
    applyLevel,
    giveUp() {
      live.delete(this);
      object.removeFromParent();
      object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      [material, ...textures].forEach((x) => x.dispose());
      onGiveUp?.();
    },
  });
  return { object, uCam };
}
