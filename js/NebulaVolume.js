/**
 * Nébuleuse en vrai volume : le regard traverse le gaz point par point (lancer de rayons).
 * De face on retrouve la photo ; en tournant, la matière garde son épaisseur.
 * Données préparées par tools/nebula_relief.py. Trois qualités : complète, légère, puis abandon
 * (l'appelant reprend l'ancien rendu) si l'appareil ne suit pas.
 */
import * as THREE from "three";

const LEVELS = {
  high: { steps: 96, pixels: 650000, detail: true },
  light: { steps: 44, pixels: 170000, detail: false },
};
const SLOW = 30; // ms par image au-delà desquelles on descend d'un cran
const HALF_Z = 0.36; // demi-profondeur de la boîte, en largeur de nébuleuse

// Réglages par nébuleuse : fichiers, direction de la lumière
const NEBULAE = {
  "pillars-of-creation": { file: "pillars", light: [0.25, 0.9, 0.35] },
};

/** ?nebula=high|light|off force une qualité (essais) et coupe l'adaptation. */
const forced = new URLSearchParams(window.location.search).get("nebula");
let level = forced || (
  window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4
    ? "light" : "high");

export const hasVolume = (id) => id in NEBULAE && level !== "off";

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

// Forme commune au gaz et aux étoiles. q : position dans la nébuleuse, largeur = 1, +Z vers le système solaire
const SHAPE = /* glsl */ `
  uniform sampler2D uRelief;
  vec4 relief(vec2 p){ return textureLod(uRelief, p + 0.5, 0.0); }
  // > 0 dans la matière dense
  float solid(vec3 q, vec4 r){ return r.r * 0.16 - abs(q.z - (r.g - 0.5) * 0.6); }
  // Le gaz s'étale en profondeur, plus épais là où il brille
  float veil(vec3 q, vec4 r){
    float s = 0.1 + 0.1 * r.b;
    float z = (q.z + 0.03) / s;
    return exp(-z * z) / (s * 1.7725);
  }`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  uniform sampler2D uGas, uMatter;
  uniform sampler3D uNoise;
  uniform vec3 uCam, uLight;
  uniform float uTime;
  in vec3 vLocal;
  out vec4 outColor;
  ${SHAPE}

  // Bruit lu de biais : ses répétitions ne s'alignent pas avec le regard
  const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);

  void main(){
    vec3 rd = normalize(vLocal - uCam);
    vec3 inv = 1.0 / rd;
    vec3 half_ = vec3(0.5, 0.5, ${HALF_Z});
    vec3 a = (-half_ - uCam) * inv, b = (half_ - uCam) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    float t = max(max(lo.x, lo.y), max(lo.z, 0.0));
    float end = min(hi.x, min(hi.y, hi.z));
    if (end <= t) { outColor = vec4(0.0); return; }

    float side = 1.0 - rd.z * rd.z; // 0 : dans l'axe de la photo ; 1 : de profil
    float dsMax = 1.35 / float(STEPS), dsMin = dsMax * 0.3;
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    t += dsMax * dither;
    vec3 sum = vec3(0.0);
    float through = 1.0;

    for (int i = 0; i < STEPS; i++){
      if (t > end || through < 0.02) break;
      vec3 q = uCam + rd * t;
      vec4 r = relief(q.xy);
      if (r.r + r.b < 0.012) { t += dsMax * 1.6; continue; }
      vec2 n = texture(uNoise, TURN * q * 2.3 + vec3(0.0, 0.0, uTime)).rg;
      float f = solid(q, r);
      // Le bruit sculpte la surface ; le contour vu de face reste celui de la photo
      float bumps = (n.x - 0.5) * 0.07;
      #ifdef DETAIL
        vec2 fine = texture(uNoise, TURN * q * 11.0 + 0.37).rg;
        bumps += (fine.g - 0.6) * 0.045;
      #else
        vec2 fine = n;
      #endif
      f += bumps * smoothstep(0.02, 0.3, r.r);
      float ds = clamp(abs(f) * 0.6, dsMin, dsMax);

      // Gaz : lumière répartie en profondeur, sa somme redonne la photo
      float g = veil(q, r) * (0.35 + 1.3 * n.x) * smoothstep(${HALF_Z}, 0.24, abs(q.z));
      vec2 drift = (vec2(n.x, fine.x) - 0.5) * 0.11 * side;
      vec3 gas = textureLod(uGas, q.xy + 0.5 + drift, 2.0 * side).rgb;
      float lum = max(gas.r, max(gas.g, gas.b));
      sum += through * gas * g * ds * 1.25;
      through *= exp(-g * ds * (0.25 + 1.1 * lum));

      float dense = smoothstep(-0.002, 0.012, f) * smoothstep(0.015, 0.06, r.r) * smoothstep(-0.43, -0.3, q.y + (n.x - 0.5) * 0.12);
      if (dense > 0.0) {
        vec2 slide = (vec2(n.x, fine.g) - vec2(0.5, 0.6)) * vec2(0.05, 0.09) * side;
        vec3 matter = textureLod(uMatter, q.xy + 0.5 + slide, 0.7 * side).rgb;
        #ifdef DETAIL
          vec3 l = q + uLight * 0.03;
          float open = clamp(0.5 - (solid(l, relief(l.xy)) - f + bumps) * 14.0, 0.0, 1.0);
        #else
          float open = clamp(0.4 + q.y * 0.8 + (n.x - 0.5), 0.0, 1.0);
        #endif
        // De face, la photo contient déjà ses ombres ; de profil, on les calcule
        float shade = (0.3 + 1.25 * open) * (0.55 + 0.75 * fine.g);
        matter *= mix(1.0, shade, side);
        // Peau brûlée par le rayonnement des étoiles massives
        float skin = (1.0 - smoothstep(0.0, 0.016, f)) * open * side;
        matter += vec3(0.42, 0.3, 0.13) * skin * 0.55;
        float alpha = 1.0 - exp(-dense * 130.0 * ds);
        sum += through * alpha * matter * 1.15;
        through *= 1.0 - alpha;
      }
      t += ds;
    }
    outColor = vec4(sum, 1.0 - through);
  }`;

const VERTEX = /* glsl */ `
  out vec3 vLocal;
  void main(){ vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Étoiles de la photo, replacées en 3D : la matière qui passe devant les cache
function buildStars(stars, relief, color, uRelief, uCam) {
  const position = [];
  const tint = [];
  const size = [];
  const add = (x, y, z, s, rgb) => { position.push(x, y, z); size.push(s); tint.push(...rgb); };
  stars.forEach(([x, y, s, r, g, b]) => {
    const p = relief.at(x - 0.5, 0.5 - y);
    // Devant une colonne, l'étoile est au premier plan ; dans le gaz, elle peut être n'importe où
    const z = p.half > 0.01 ? p.axis + p.half + 0.03 + Math.random() * 0.12 : (Math.random() - 0.5) * 0.4;
    add(x - 0.5, 0.5 - y, z, s / 1024, [r, g, b].map((v) => (v / 255) ** 2.2));
  });
  for (let i = 0; i < 80; i++) {
    const c = new THREE.Color(0xffffff).lerp(color, Math.random() * 0.5);
    add((Math.random() - 0.5) * 0.85, (Math.random() - 0.5) * 0.85, (Math.random() - 0.5) * 0.65, 0.002 + Math.random() ** 3 * 0.005, [c.r, c.g, c.b]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 3));
  geometry.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uRelief, uCam, uScale: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      in vec3 tint; in float size;
      uniform vec3 uCam; uniform float uScale;
      out vec3 vTint; out float vBig;
      ${SHAPE}
      void main(){
        float seen = 1.0;
        vec3 ray = uCam - position;
        ray *= min(1.0, 0.9 / length(ray));
        for (int i = 1; i <= 24; i++){
          vec3 q = position + ray * float(i) / 24.0;
          if (max(abs(q.x), abs(q.y)) > 0.5) break;
          vec4 r = relief(q.xy);
          seen *= 1.0 - 0.75 * smoothstep(-0.004, 0.012, solid(q, r)) * step(0.03, r.r);
        }
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        float px = size * uScale * 3.0 / -view.z;
        gl_PointSize = clamp(px, 1.5, 160.0);
        vBig = smoothstep(14.0, 30.0, px);
        vTint = tint * seen * min(1.0, px / 1.5);
      }`,
    fragmentShader: /* glsl */ `
      in vec3 vTint; in float vBig; out vec4 outColor;
      void main(){
        vec2 c = (gl_PointCoord - 0.5) * 2.0;
        float d = length(c);
        float glow = exp(-d * d * mix(9.0, 40.0, vBig));
        // Aigrettes en croix sur les étoiles les plus brillantes, comme sur les photos
        vec2 s = abs(vec2(c.x + c.y, c.x - c.y));
        glow += vBig * (0.5 * exp(-d * 5.0) + 0.7 * exp(-min(s.x, s.y) * 28.0) * exp(-d * 3.5));
        outColor = vec4(vTint * glow * (1.0 - smoothstep(0.8, 1.0, d)), 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 2;
  points.frustumCulled = false;
  return points;
}

// Copie du relief lisible en JavaScript : densité autour du vaisseau, place des étoiles
function readRelief(image) {
  const n = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);
  return {
    at(x, y) {
      const i = Math.floor((x + 0.5) * n);
      const j = Math.floor((0.5 - y) * n);
      if (i < 0 || j < 0 || i >= n || j >= n) return { half: 0, axis: 0, gas: 0 };
      const k = (j * n + i) * 4;
      return { half: (data[k] / 255) * 0.16, axis: (data[k + 1] / 255 - 0.5) * 0.6, gas: data[k + 2] / 255 };
    },
  };
}

/**
 * Renvoie { object, densityAt } ou lève une erreur si les données manquent.
 * `onTooSlow` est appelé une fois si même la version légère rame : l'objet s'est alors retiré.
 */
export async function createNebula(id, width, color, onTooSlow) {
  const { file, light } = NEBULAE[id];
  const base = `img/gen/nebula/${file}`;
  const loader = new THREE.TextureLoader();
  const [gas, matter, reliefTex, stars] = await Promise.all([
    loader.loadAsync(`${base}-gas.webp`),
    loader.loadAsync(`${base}-matter.webp`),
    loader.loadAsync(`${base}-relief.webp`),
    fetch(`${base}-stars.json`).then((r) => (r.ok ? r.json() : [])),
  ]);
  gas.colorSpace = matter.colorSpace = THREE.SRGBColorSpace;
  reliefTex.colorSpace = THREE.NoColorSpace;
  reliefTex.generateMipmaps = false;
  reliefTex.minFilter = THREE.LinearFilter;
  const relief = readRelief(reliefTex.image);

  const uRelief = { value: reliefTex };
  const uCam = { value: new THREE.Vector3() };
  const box = new THREE.BoxGeometry(1, 1, HALF_Z * 2);
  const gasMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: {
      uRelief, uCam,
      uGas: { value: gas },
      uMatter: { value: matter },
      uNoise: { value: noise3D() },
      uLight: { value: new THREE.Vector3(...light).normalize() },
      uTime: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const applyLevel = () => {
    gasMaterial.defines = { STEPS: LEVELS[level].steps, ...(LEVELS[level].detail ? { DETAIL: "" } : {}) };
    gasMaterial.needsUpdate = true;
  };
  if (!LEVELS[level]) level = "light";
  applyLevel();

  // Le gaz est calculé à part, en petit, puis posé dans la scène : le vaisseau, opaque, reste net devant
  const lowScene = new THREE.Scene();
  const lowMesh = new THREE.Mesh(box, gasMaterial);
  lowMesh.frustumCulled = false;
  lowMesh.matrixAutoUpdate = false;
  lowScene.add(lowMesh);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });

  const mesh = new THREE.Mesh(box, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { tGas: { value: target.texture }, uSize: { value: new THREE.Vector2() } },
    vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // Petit flou en croix : efface le grain du lancer de rayons
    fragmentShader: `
      uniform sampler2D tGas; uniform vec2 uSize; out vec4 outColor;
      void main(){
        vec2 uv = gl_FragCoord.xy / uSize, px = 0.75 / vec2(textureSize(tGas, 0));
        outColor = 0.25 * (texture(tGas, uv + px) + texture(tGas, uv - px) + texture(tGas, uv + vec2(px.x, -px.y)) + texture(tGas, uv + vec2(-px.x, px.y)));
      }`,
  }));
  mesh.renderOrder = 1; // après les étoiles du fond, que la matière dense cache
  mesh.frustumCulled = false;

  const starPoints = buildStars(stars, relief, new THREE.Color(color), uRelief, uCam);
  const object = new THREE.Group();
  object.add(mesh, starPoints);
  object.scale.setScalar(width);

  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const inverse = new THREE.Matrix4();
  const start = performance.now();
  let last = 0;
  let average = 0;
  let frames = 0;

  // Mesure la cadence réelle et baisse la qualité si besoin, sans jamais remonter (pas de va-et-vient)
  function watchSpeed(now) {
    const ms = now - last;
    last = now;
    if (forced || ms < 4) return;
    if (ms > 1000) { frames = 0; return; } // onglet en pause ou nébuleuse hors champ
    average = frames ? average + (ms - average) * 0.08 : ms;
    if (++frames < 45 || average < SLOW) return;
    frames = 0;
    if (level === "high") {
      level = "light";
      applyLevel();
    } else {
      level = "off";
      queueMicrotask(() => { // pas pendant le rendu en cours
        object.removeFromParent();
        [target, gas, matter, reliefTex, box, gasMaterial, mesh.material, starPoints.geometry, starPoints.material].forEach((x) => x.dispose());
        onTooSlow();
      });
    }
  }

  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (level === "off") return;
    const now = performance.now();
    watchSpeed(now);
    const current = renderer.getRenderTarget();
    if (current) size.set(current.width, current.height);
    else renderer.getDrawingBufferSize(size);
    mesh.material.uniforms.uSize.value.copy(size);
    const scale = Math.min(0.7, Math.sqrt(LEVELS[level === "off" ? "light" : level].pixels / (size.x * size.y)));
    const w = Math.max(1, Math.round(size.x * scale));
    const h = Math.max(1, Math.round(size.y * scale));
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    inverse.copy(mesh.matrixWorld).invert();
    uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
    lowMesh.matrix.copy(mesh.matrixWorld);
    gasMaterial.uniforms.uTime.value = ((now - start) / 1000) * 0.004;
    starPoints.material.uniforms.uScale.value = (size.y * camera.projectionMatrix.elements[5] * width) / 2;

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

  const local = new THREE.Vector3();
  return {
    object,
    /** Densité (0 à 1) à une position du monde : les colonnes secouent, le vide entre elles est calme. */
    densityAt(position) {
      const q = object.worldToLocal(local.copy(position));
      if (Math.abs(q.z) > HALF_Z) return { gas: 0, solid: 0 };
      const r = relief.at(q.x, q.y);
      const spread = 0.1 + 0.1 * r.gas;
      return {
        gas: r.gas * Math.exp(-(((q.z + 0.03) / spread) ** 2)),
        solid: r.half > 0.01 ? THREE.MathUtils.smoothstep(r.half - Math.abs(q.z - r.axis), -0.02, 0.02) : 0,
      };
    },
  };
}
