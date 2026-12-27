/**
 * Nébuleuses en vrai volume. De face on retrouve la photo ; en tournant, la matière garde
 * son épaisseur. Données préparées par tools/nebula_relief.py, rendu par js/VolumeCore.js.
 */
import * as THREE from "three";
import { createVolume, volumesOn } from "./VolumeCore.js";

const HALF_Z = 0.36; // demi-profondeur de la boîte, en largeur de nébuleuse

// Formes : colonnes dressées, matière flottant dans le gaz, cavité, coque de filaments
const KINDS = { pillars: 0, clouds: 1, cavity: 2, shell: 3 };
const NEBULAE = {
  "pillars-of-creation": { file: "pillars", kind: KINDS.pillars, light: [0.25, 0.9, 0.35] },
  "carina-nebula": { file: "carina", kind: KINDS.clouds, light: [0.3, 0.85, 0.3] },
  "orion-nebula": { file: "orion", kind: KINDS.cavity, light: [0, 0, 1] },
  "crab-nebula": { file: "crab", kind: KINDS.shell, light: [0, 0, 1] },
};

export const hasVolume = (id) => id in NEBULAE && volumesOn();

// Forme commune au gaz et aux étoiles. q : position dans la nébuleuse, largeur = 1, +Z vers le système solaire
const SHAPE = /* glsl */ `
  uniform sampler2D uRelief;
  vec4 relief(vec2 p){ return textureLod(uRelief, p + 0.5, 0.0); }
  // > 0 dans la matière dense
  float solid(vec3 q, vec4 r){
    #if KIND >= 2
      return -1.0;
    #else
      return r.r * 0.16 - abs(q.z - (r.g - 0.5) * 0.6);
    #endif
  }`;

const MARCH = /* glsl */ `
  uniform sampler2D uGas, uMatter;
  uniform vec3 uLight;
  ${SHAPE}
  // Répartition en profondeur, de somme 1 : la lumière cumulée de face redonne la photo
  float slab(float z, float s){ z /= s; return exp(-z * z) / (s * 1.7725); }

  // Vu à peu près de face, tout le rayon lit le même point de la photo : elle reste nette au lieu de filer
  vec2 focus(vec3 q, vec3 rd, float plane){
    float k = 0.92 * smoothstep(0.3, 0.8, rd.z * rd.z);
    return q.xy + clamp(rd.xy / (abs(rd.z) < 0.2 ? 1.0 : rd.z) * (plane - q.z), -0.35, 0.35) * k;
  }

  #if KIND == 3
  // Reste de supernova : des filaments nouent une coque autour d'un cœur diffus
  // Un filament est la rencontre de deux surfaces de bruit : une vraie courbe dans l'espace
  float thread(vec3 q, float scale, float width){
    float a = noise(q * scale).r - 0.5, b = noise(q * scale + 0.43).r - 0.5;
    return exp(-(a * a + b * b) / width);
  }
  vec4 march(vec3 rd, float t, float end, float dither){
    vec3 sum = vec3(0.0);
    float through = 1.0, front = smoothstep(0.45, 0.9, rd.z * rd.z);
    float ds = max((end - t) / float(STEPS), 0.0075);
    t += ds * dither;
    for (int i = 0; i < STEPS; i++, t += ds){
      if (t > end || through < 0.02) break;
      vec3 q = uCam + rd * t;
      vec2 n = noise(q * 2.6 + vec3(0.0, 0.0, uTime * 0.004));
      float H = relief(q.xy).r * 0.4 * (0.8 + 0.4 * n.x);
      if (H < 0.03) continue;
      float e = abs(q.z) / H;
      if (e > 1.15) continue;
      float rim = smoothstep(0.03, 0.13, H);
      vec2 uv = focus(q, rd, 0.0) + 0.5;

      // De côté : filaments en 3D, crème au cœur puis orange et rouges au bord
      float r = max(e, length(q.xy * vec2(1.0, 1.1)) / 0.42);
      float shell = smoothstep(0.25, 0.6, r) * smoothstep(1.15, 0.85, e);
      vec3 bent = q + (n.x - 0.5) * 0.05;
      float web = thread(bent, 0.8, 0.0009) + 0.8 * thread(bent + 0.2, 1.5, 0.0014);
      #ifdef DETAIL
        web += 0.5 * thread(bent + 0.7, 2.8, 0.0022);
      #endif
      vec3 hue = mix(vec3(1.0, 0.72, 0.5), vec3(1.0, 0.33, 0.09), smoothstep(0.35, 0.75, r));
      hue = mix(hue, vec3(0.75, 0.1, 0.03), smoothstep(0.75, 1.05, r));
      vec3 knots = hue * (web * 13.0 + 0.16) * shell;
      // De face : les filaments de la photo, posés sur la même coque
      float s = (e - 0.62 - (n.x - 0.5) * 0.7) / 0.24;
      vec3 photo = textureLod(uMatter, uv, 0.0).rgb * exp(-s * s) / max(0.85 * H, 0.08) * 1.15;
      vec3 threads = mix(knots, photo + knots * 0.16, front) * rim;

      vec3 core = textureLod(uGas, uv, 1.5 * (1.0 - front)).rgb * slab(q.z, 0.15) * (0.4 + 1.2 * n.x) * mix(1.5, 1.0, front);
      sum += through * (threads + core) * ds;
      through *= exp(-ds * (0.5 * max(threads.r, threads.g) + 0.35 * core.b));
    }
    return vec4(sum, 1.0 - through);
  }
  #else
  vec4 march(vec3 rd, float t, float end, float dither){
    float side = 1.0 - rd.z * rd.z; // 0 : dans l'axe de la photo ; 1 : de profil
    float dsMax = 1.35 / float(STEPS), dsMin = dsMax * 0.3;
    t += dsMax * dither;
    vec3 sum = vec3(0.0);
    float through = 1.0;

    for (int i = 0; i < STEPS; i++){
      if (t > end || through < 0.02) break;
      vec3 q = uCam + rd * t;
      #if KIND == 2
        vec2 uv = focus(q, rd, -0.1);
        vec4 r = relief(uv);
      #else
        vec2 uv = focus(q, rd, -0.03);
        vec4 r = relief(q.xy);
        r.b = relief(uv).b;
      #endif
      if (r.r + r.b < 0.012) { t += dsMax * 1.6; continue; }
      vec2 n = noise(q * 2.3 + vec3(0.0, 0.0, uTime * 0.004));
      #ifdef DETAIL
        vec2 fine = noise(q * 11.0 + 0.37);
      #else
        vec2 fine = n;
      #endif
      float edge = smoothstep(uHalf.z, uHalf.z * 0.75, abs(q.z));
      vec2 drift = (vec2(n.x, fine.x) - 0.5) * side;

      #if KIND == 2
        // Cavité : une nappe lumineuse épouse la paroi, un voile diffus la prolonge
        float z = q.z - (r.g - 0.5) * 0.6 - (n.x - 0.5) * 0.16 - (fine.g - 0.6) * 0.03;
        float sheet = slab(z, 0.03 + 0.03 * r.b) * 0.68 * edge;
        float haze = slab(z - 0.05, 0.14) * 0.32 * edge * (0.4 + 1.2 * n.x);
        float ds = clamp(abs(z) * 0.45, dsMin, dsMax);
        vec3 bright = textureLod(uMatter, uv + 0.5 + drift * 0.06, 0.0).rgb * (1.0 + (fine.g - 0.6) * side * 1.5);
        sum += through * (bright * sheet + textureLod(uGas, uv + 0.5 + drift * 0.1, 0.0).rgb * haze) * ds * 1.3;
        through *= exp(-ds * (sheet * (0.35 + 0.8 * r.b) + haze * 0.5));
      #else
        // Le bruit sculpte la surface ; le contour vu de face reste celui de la photo
        float f = solid(q, r);
        float bumps = (n.x - 0.5) * 0.07;
        #ifdef DETAIL
          bumps += (fine.g - 0.6) * 0.045;
        #endif
        #if KIND == 1
          bumps *= 0.45;
        #endif
        f += bumps * smoothstep(0.02, 0.3, r.r);
        float ds = clamp(abs(f) * 0.6, dsMin, dsMax);
        #if KIND == 0
          float g = slab(q.z + 0.03, 0.1 + 0.1 * r.b) * (0.35 + 1.3 * n.x) * edge;
        #else
          // Nappes brillantes à des profondeurs variées, sinon tout le gaz tient dans une galette
          float g = slab(q.z + 0.03 - (n.x - 0.5) * 0.42, 0.07 + 0.08 * r.b) * (0.6 + 0.65 * fine.g) * edge;
          ds = min(ds, dsMax * 0.8);
        #endif
        vec3 gas = textureLod(uGas, uv + 0.5 + drift * 0.11, 2.0 * side).rgb;
        float lum = max(gas.r, max(gas.g, gas.b));
        sum += through * gas * g * ds * 1.25;
        through *= exp(-g * ds * (0.25 + 1.1 * lum));

        float dense = smoothstep(-0.002, 0.012, f) * smoothstep(0.015, 0.06, r.r);
        #if KIND == 0
          dense *= smoothstep(-0.43, -0.3, q.y + (n.x - 0.5) * 0.12);
        #endif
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
          #if KIND == 1
            matter *= 1.0 - 0.45 * side;
            skin *= 0.35;
          #endif
          matter += vec3(0.42, 0.3, 0.13) * skin * 0.55;
          float alpha = 1.0 - exp(-dense * 130.0 * ds);
          sum += through * alpha * matter * 1.15;
          through *= 1.0 - alpha;
        }
      #endif
      t += ds;
    }
    return vec4(sum, 1.0 - through);
  }
  #endif`;

// Étoiles de la photo, replacées en 3D : la matière qui passe devant les cache
function buildStars(stars, relief, color, kind, uRelief, uCam) {
  const position = [];
  const tint = [];
  const size = [];
  const add = (x, y, z, s, rgb) => { position.push(x, y, z); size.push(s); tint.push(...rgb); };
  stars.forEach(([x, y, s, r, g, b]) => {
    const p = relief.at(x - 0.5, 0.5 - y);
    // Devant une colonne, l'étoile est au premier plan ; dans le gaz, elle peut être n'importe où
    const z = kind !== KINDS.shell && p.half > 0.01 ? p.axis + p.half + 0.03 + Math.random() * 0.12 : (Math.random() - 0.5) * 0.4;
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
    defines: { KIND: kind },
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

/** Renvoie { object, densityAt } ou lève une erreur si les données manquent (voir createVolume pour onGiveUp). */
export async function createNebula(id, width, color, onGiveUp) {
  const { file, kind, light } = NEBULAE[id];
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

  let starPoints = null;
  const { object, uCam } = createVolume({
    half: new THREE.Vector3(0.5, 0.5, kind === KINDS.shell ? 0.4 : HALF_Z),
    width,
    march: MARCH,
    defines: { KIND: kind },
    uniforms: { uRelief, uGas: { value: gas }, uMatter: { value: matter }, uLight: { value: new THREE.Vector3(...light).normalize() } },
    textures: [gas, matter, reliefTex],
    onGiveUp,
    onFrame: ({ camera, height }) => {
      starPoints.material.uniforms.uScale.value = (height * camera.projectionMatrix.elements[5] * width) / 2;
    },
  });
  starPoints = buildStars(stars, relief, new THREE.Color(color), kind, uRelief, uCam);
  object.add(starPoints);

  const local = new THREE.Vector3();
  return {
    object,
    /** Densité (0 à 1) à une position du monde : la matière secoue, le vide est calme. */
    densityAt(position) {
      const q = object.worldToLocal(local.copy(position));
      if (Math.abs(q.z) > HALF_Z) return { gas: 0, solid: 0 };
      const r = relief.at(q.x, q.y);
      if (kind === KINDS.shell) {
        const e = Math.abs(q.z) / Math.max(0.01, (r.half / 0.16) * 0.4);
        return { gas: e < 1 ? Math.max(0.35, r.gas) : 0, solid: e < 1 ? 0.6 * r.gas * THREE.MathUtils.smoothstep(e, 0.4, 0.75) : 0 };
      }
      const axis = kind === KINDS.cavity ? r.axis : -0.03;
      const spread = 0.1 + 0.1 * r.gas;
      return {
        gas: r.gas * Math.exp(-(((q.z - axis) / spread) ** 2)),
        solid: kind !== KINDS.cavity && r.half > 0.01 ? THREE.MathUtils.smoothstep(r.half - Math.abs(q.z - r.axis), -0.02, 0.02) : 0,
      };
    },
  };
}
