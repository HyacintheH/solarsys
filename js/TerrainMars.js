/**
 * Mars de l'orbite jusqu'au ras du sol : un globe découpé en tuiles de plus en plus fines à
 * l'approche (js/TuileMars.js), son ciel de poussière et ses ombres, calculées sur la vraie carte.
 * L'origine de la scène suit le vaisseau : les nombres restent petits, rien ne tremble.
 */
import * as THREE from "three";
import { CASES, DEMI_FACE, NIVEAU_MAX, RAYON, Relief, poser, versDirection } from "./ReliefMars.js";
import { loadGen } from "./TextureLibrary.js";

const PRES = 1.75; // une tuile se découpe quand on est à moins de 1,75 fois sa largeur
const ECHELLES = [11, 14, 17, 20]; // finesse des quatre couches de grain : 2,6 km, 325 m, 41 m, 5 m

// Ciel et brume partagent ces formules : au loin, le sol se fond exactement dans l'horizon
const AIR = `
  uniform vec3 uSun; uniform vec3 uUp; uniform float uAlt; uniform float uDust; uniform float uSoir;
  const float H = 11000.0;
  vec3 lueur(vec3 dir) {
    float c = dot(dir, uSun);
    float low = clamp(dot(uSun, uUp), -0.2, 1.0);
    float day = smoothstep(-0.16, 0.16, low);
    vec3 dusty = mix(vec3(0.66, 0.40, 0.225), vec3(0.36, 0.23, 0.18), uSoir);
    // Près du Soleil, la poussière fine diffuse le bleu : le halo des couchers de Soleil martiens
    vec3 cool = mix(vec3(1.0, 0.86, 0.70), vec3(0.42, 0.62, 0.95), uSoir);
    float wide = exp((c - 1.0) * 5.0), tight = exp((c - 1.0) * 60.0);
    return vec3(0.010, 0.014, 0.026) * uSoir + (dusty * (0.66 + 0.4 * wide) + cool * (wide * mix(0.16, 0.34, uSoir) + tight * mix(0.45, 1.1, uSoir))) * day;
  }`;

const VERTEX = `
  attribute vec2 aExtra; attribute vec2 aGrid;
  uniform vec3 uCentre; uniform float uMorph; uniform vec3 uSun; uniform sampler2D uRelief; uniform vec2 uLon;
  uniform vec4 uGrain[4];
  varying vec2 vTile; varying vec3 vRel; varying float vH; varying float vShade; varying vec2 vMap;
  varying vec2 vG0; varying vec2 vG1; varying vec2 vG2; varying vec2 vG3; varying vec3 vUpP;
  const float R = ${RAYON.toFixed(1)};
  float relief(vec3 d) {
    return texture2D(uRelief, vec2(atan(-d.z, d.x) * 0.15915494, 0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989)).r;
  }
  void main() {
    vec3 up = normalize(uCentre + position / R);
    float far = length((modelViewMatrix * vec4(position, 1.0)).xyz);
    float m = smoothstep(0.62, 0.96, far / uMorph);
    vec3 p = position + up * aExtra.x * m;
    vH = aExtra.y + aExtra.x * m;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vRel = mat3(modelMatrix) * p + modelMatrix[3].xyz - cameraPosition;
    vUpP = up;
    vTile = aGrid;
    // Ombres portées : on remonte vers le Soleil et on regarde si une montagne dépasse
    float rise = dot(up, uSun);
    float shade = 0.0;
    if (rise > -0.05) {
      vec3 start = up * (1.0 + (vH + 130.0) / R);
      for (int i = 1; i <= PAS_OMBRE; i++) {
        float k = float(i) / float(PAS_OMBRE);
        float t = 90000.0 * k * k;
        vec3 q = start + uSun * (t / R);
        float l = length(q);
        float over = relief(q / l) - (l - 1.0) * R;
        shade = max(shade, smoothstep(-0.008, 0.035, over / (t + uMorph * 0.06)));
      }
    } else shade = 1.0;
    vShade = 1.0 - shade;
    float lon = atan(-up.z, up.x) * 0.15915494;
    lon += floor(uLon.x - lon + 0.5); // même tour de planète pour toute la tuile
    vMap = vec2(lon + 0.5, asin(clamp(up.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    vG0 = uGrain[0].xy + aGrid * uGrain[0].z; vG1 = uGrain[1].xy + aGrid * uGrain[1].z;
    vG2 = uGrain[2].xy + aGrid * uGrain[2].z; vG3 = uGrain[3].xy + aGrid * uGrain[3].z;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = `
  uniform sampler2D uNormal; uniform sampler2D uMap; uniform sampler2D uDetail; uniform vec3 uTu; uniform vec3 uTv;
  uniform float uCells; uniform vec3 uShip; uniform float uShipSize; uniform float uLamp; uniform vec3 uNose;
  varying vec2 vTile; varying vec3 vRel; varying float vH; varying float vShade; varying vec2 vMap;
  varying vec2 vG0; varying vec2 vG1; varying vec2 vG2; varying vec2 vG3; varying vec3 vUpP;
  ${AIR}
  // Deux lectures tournées l'une par rapport à l'autre : la répétition ne se voit plus
  vec4 couche(vec2 p) {
    vec4 a = texture2D(uDetail, p), b = texture2D(uDetail, vec2(2.0 * p.x + p.y, 2.0 * p.y - p.x) + 0.37);
    vec2 s = b.rg - 0.5; // pente ramenée dans le repère du sol
    return vec4(a.rg * 0.55 + 0.225 + vec2(2.0 * s.x - s.y, s.x + 2.0 * s.y) * 0.26, (a.b + b.b) * 0.5, 1.0);
  }
  void main() {
    vec4 n4 = texture2D(uNormal, (vTile * uCells + 0.5) / (uCells + 1.0));
    vec3 up = normalize(vUpP);
    vec3 n = normalize(n4.xyz);
    float dist = length(vRel);
    vec3 dir = vRel / dist;
    float flatness = dot(n, up);
    float cliff = 1.0 - smoothstep(0.78, 0.95, flatness);
    vec4 g0 = couche(vG0), g1 = couche(vG1), g2 = couche(vG2), g3 = couche(vG3);
    vec2 s = (g1.rg - 0.5) * 0.55 + (g2.rg - 0.5) * 0.85 + (g3.rg - 0.5) * 0.8;
    n = normalize(n - uTu * s.x - uTv * s.y);

    // Couleurs : la carte de Mars donne les grandes régions, la pente dit si c'est du roc ou de la poussière
    vec3 map = texture2D(uMap, vMap).rgb;
    float tone = dot(map, vec3(0.35, 0.45, 0.2));
    float ice = smoothstep(0.42, 0.62, map.b);
    float grain = (g0.b - 0.5) * 0.5 + (g1.b - 0.5) * 0.6 + (g2.b - 0.5) * 0.5 + (g3.b - 0.5) * 0.75;
    vec3 dust = mix(map, tone * vec3(1.55, 0.92, 0.60), 0.5) * 0.86 + vec3(0.025, 0.012, 0.007);
    dust *= 1.12 / (1.0 + 0.85 * dust.r);
    vec3 col = dust * (1.0 + grain * 1.1);
    col = mix(col, vec3(0.085, 0.062, 0.055), smoothstep(0.12, 0.5, grain) * 0.4); // sable de basalte
    // Strates des falaises
    float y = vH + (g0.b - 0.5) * 260.0 + (g1.b - 0.5) * 70.0;
    float wave = fwidth(y);
    float bands = 0.5 * sin(y * 0.0150) * (1.0 - smoothstep(60.0, 150.0, wave)) + 0.32 * sin(y * 0.047 + 1.3) * (1.0 - smoothstep(12.0, 40.0, wave)) + 0.28 * sin(y * 0.19 + 0.6) * (1.0 - smoothstep(3.0, 9.0, wave));
    vec3 rock = mix(vec3(0.10, 0.045, 0.030), vec3(0.36, 0.165, 0.085), smoothstep(-0.75, 0.75, bands));
    rock *= 0.85 + grain * 0.8;
    col = mix(col, rock, cliff * 0.85);
    // Sable sombre dans les creux plats
    float hollow = clamp(n4.w * 7.0, -0.5, 1.0);
    col *= 1.0 - 0.28 * max(hollow, 0.0) + 0.16 * max(-hollow, 0.0);
    col = mix(col, vec3(0.80, 0.77, 0.74) * (0.9 + grain * 0.3), ice);

    // Ombre du vaisseau
    vec3 toShip = uShip - vRel;
    float along = dot(toShip, uSun);
    float off = length(toShip - uSun * along);
    float ship = along > 0.0 ? 1.0 - smoothstep(0.35, 1.0, off / (uShipSize + along * 0.012)) : 0.0;
    float sunLow = dot(uSun, uUp);
    float light = max(dot(n, uSun), 0.0) * vShade * (1.0 - ship * 0.75 * uShipSize / (uShipSize + along * 0.012));
    vec3 sunColor = mix(vec3(3.0, 2.6, 2.2), vec3(1.9, 1.45, 1.3), uSoir) * smoothstep(-0.04, 0.08, sunLow);
    vec3 sky = mix(vec3(0.34, 0.25, 0.20), vec3(0.20, 0.18, 0.22), uSoir) * smoothstep(-0.2, 0.15, sunLow) + vec3(0.075, 0.09, 0.14) * uSoir;
    float ao = clamp(1.0 - max(hollow, 0.0) * 0.45, 0.4, 1.0) * (0.62 + 0.38 * flatness);
    vec3 lit = col * (sunColor * light + sky * ao * (0.8 + 0.4 * max(dot(n, up), 0.0)));
    // Phare du vaisseau, la nuit
    float cone = smoothstep(0.80, 0.98, dot(normalize(vRel - uShip), uNose));
    lit += col * vec3(1.0, 0.95, 0.85) * cone * uLamp * 60.0 / (60.0 + dot(vRel - uShip, vRel - uShip) * 0.0005);

    // Brume de poussière, plus dense en bas
    float a = uAlt, b = vH;
    float dh = b - a;
    float mean = abs(dh) < 40.0 ? exp(-a / H) : H * (exp(-a / H) - exp(-b / H)) / dh;
    float tau = uDust * dist * clamp(mean, 0.0, 2.6);
    // Voile fin au fond des vallées
    float low = exp(-max(b + 3300.0, 0.0) / 800.0);
    tau += uDust * 1.1 * low * min(dist, 60000.0) * smoothstep(3000.0, 26000.0, dist);
    float fog = 1.0 - exp(-tau);
    gl_FragColor = vec4(mix(lit, lueur(dir), fog), 1.0);
  }`;

const CIEL_V = `
  varying vec3 vDir;
  void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.999999; }`;

const CIEL_F = `
  varying vec3 vDir; uniform float uTime;
  ${AIR}
  const float R = ${RAYON.toFixed(1)};
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 dir = normalize(vDir);
    float mu = dot(dir, uUp);
    float r = (R + uAlt) / 1000.0, top = (R + 90000.0) / 1000.0;
    float mid = -r * mu;                    // point du rayon le plus proche du sol
    float rt2 = r * r * (1.0 - mu * mu);
    float half2 = top * top - rt2;
    float tau = 0.0;
    if (half2 > 0.0) {
      float end = mid + sqrt(half2);
      float start = max(0.0, mid - sqrt(half2));
      if (end > start) {
        float k = (end - start) / 24.0;
        for (int i = 0; i < 24; i++) {
          float t = start + (float(i) + 0.5) * k;
          float h = sqrt(rt2 + (t - mid) * (t - mid)) - R / 1000.0;
          tau += exp(-clamp(h, -8.0, 200.0) / 11.0) * k * 1000.0;
        }
      }
    }
    tau = min(tau * uDust, 12.0);
    vec3 col = lueur(dir) * (1.0 - exp(-tau * mix(1.0, 4.5, exp(-uAlt / 16000.0) * smoothstep(0.0, 0.25, mu))));
    // Nuages de glace très hauts et très fins
    if (mu > 0.02 && uAlt < 42000.0) {
      float t = (45000.0 - uAlt) / (mu + 0.06);
      vec3 p = (uUp * (R + uAlt) + dir * t) / 30000.0;
      vec3 q = p * vec3(1.0, 1.7, 1.0) + uTime * 0.004;
      float c = noise(q) * 0.5 + noise(q * 2.3) * 0.3 + noise(q * 5.1) * 0.2;
      c = smoothstep(0.5, 0.82, c) * smoothstep(0.02, 0.22, mu);
      col += lueur(dir) * vec3(0.9, 1.0, 1.15) * c * 0.2;
    }
    float s = dot(dir, uSun);
    float disc = smoothstep(0.99998, 0.999988, s);
    col += vec3(1.0, 0.95, 0.9) * (disc * 26.0 + exp((s - 1.0) * 2600.0) * 1.2) * exp(-tau * 0.35);
    gl_FragColor = vec4(col, 1.0);
  }`;

// Grain du sol, répété à quatre échelles : pente (rouge, vert) et teinte (bleu)
function grain() {
  const n = 512;
  const h = new Float32Array(n * n);
  let seed = 7;
  const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 1640531527) >>> 0) / 4294967296;
  for (let cells = 8, amp = 0.8; cells <= 256; cells *= 2, amp *= 0.62) {
    const g = Float32Array.from({ length: cells * cells }, () => rnd() - 0.5);
    const k = cells / n;
    for (let y = 0; y < n; y++) {
      const fy = y * k, j = Math.floor(fy), v = fy - j, sv = v * v * (3 - 2 * v);
      for (let x = 0; x < n; x++) {
        const fx = x * k, i = Math.floor(fx), u = fx - i, su = u * u * (3 - 2 * u);
        const at = (p, q) => g[((j + q) % cells) * cells + ((i + p) % cells)];
        h[y * n + x] += amp * ((at(0, 0) * (1 - su) + at(1, 0) * su) * (1 - sv) + (at(0, 1) * (1 - su) + at(1, 1) * su) * sv);
      }
    }
  }
  // Cailloux
  for (let c = 0; c < 1500; c++) {
    const r = 1.2 + 7 * rnd() ** 5, cx = rnd() * n, cy = rnd() * n, e = 0.7 + rnd() * 0.6;
    for (let y = Math.floor(-r); y <= r; y++) {
      for (let x = Math.floor(-r); x <= r; x++) {
        const d = 1 - (x * x * e + (y * y) / e) / (r * r);
        if (d > 0) h[((Math.floor(cy + y) + n) % n) * n + ((Math.floor(cx + x) + n) % n)] += Math.sqrt(d) * r * 0.045;
      }
    }
  }
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      out[o] = Math.max(0, Math.min(255, 127.5 + dx * 420));
      out[o + 1] = Math.max(0, Math.min(255, 127.5 + dy * 420));
      out[o + 2] = Math.max(0, Math.min(255, 127.5 + h[y * n + x] * 130));
      out[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Carte d'altitude réduite, pour les ombres portées
function carteOmbres(relief) {
  const k = Math.round(relief.w / 2048) || 1;
  const w = Math.floor(relief.w / k), h = Math.floor(relief.h / k);
  const out = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let q = 0; q < k; q++) for (let p = 0; p < k; p++) sum += relief.points[(y * k + q) * relief.w + x * k + p];
      out[y * w + x] = THREE.DataUtils.toHalfFloat((sum / k / k) * relief.unite);
    }
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RedFormat, THREE.HalfFloatType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const mod1 = (x) => x - Math.floor(x);

export async function creerTerrain({ scene, places, leger, avance }) {
  const cases = leger ? 32 : CASES;
  const largeur = leger ? 2880 : 5760;
  const workers = [];
  const fabrique = () => new Worker(new URL("./TuileMars.js", import.meta.url), { type: "module" });
  const premier = fabrique();
  const url = new URL(`data/mars/relief-${largeur}.bin`, document.baseURI).href;
  const carte = await new Promise((resolve, reject) => {
    premier.onerror = (e) => reject(new Error(e.message || "ouvrier"));
    premier.onmessage = ({ data }) => {
      if (data.avance !== undefined) avance?.(data.avance);
      else if (data.carte) resolve(data.carte);
      else reject(new Error(data.erreur));
    };
    premier.postMessage({ charger: url, largeur });
  });
  poser(places);
  const relief = new Relief(carte.w, carte.h, carte.points);
  const combien = leger ? 2 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
  workers.push(premier);
  while (workers.length < combien) workers.push(fabrique());
  workers.forEach((w) => w.postMessage({ carte, cases, places }));

  const sun = new THREE.Vector3(1, 0, 0);
  const air = { uSun: { value: sun }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uAlt: { value: 0 }, uDust: { value: 6.5e-6 }, uSoir: { value: 0 } };
  const blanc = new THREE.DataTexture(new Uint8Array([170, 90, 55, 255]), 1, 1);
  blanc.needsUpdate = true;
  const u = {
    ...air,
    uCentre: { value: new THREE.Vector3() }, uMorph: { value: 1 }, uRelief: { value: carteOmbres(relief) },
    uLon: { value: new THREE.Vector2() }, uGrain: { value: ECHELLES.map(() => new THREE.Vector4()) },
    uNormal: { value: null }, uMap: { value: blanc }, uDetail: { value: grain() },
    uTu: { value: new THREE.Vector3() }, uTv: { value: new THREE.Vector3() }, uCells: { value: cases * 2 },
    uShip: { value: new THREE.Vector3() }, uShipSize: { value: 8 }, uLamp: { value: 0 }, uNose: { value: new THREE.Vector3(0, 0, -1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { PAS_OMBRE: leger ? 9 : 18 },
  });
  loadGen("planets/mars").then((tex) => {
    if (!tex) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    u.uMap.value = tex;
  });

  const ciel = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    uniforms: { ...air, uTime: { value: 0 } }, vertexShader: CIEL_V, fragmentShader: CIEL_F, side: THREE.BackSide, depthWrite: false,
  }));
  ciel.frustumCulled = false;
  ciel.renderOrder = 10; // après le sol : seuls les pixels de ciel sont calculés
  const globe = new THREE.Group();
  scene.add(globe, ciel);

  // Triangles communs à toutes les tuiles, jupes comprises
  const E = cases + 1;
  const index = [];
  for (let y = 0; y < cases; y++) {
    for (let x = 0; x < cases; x++) {
      const o = y * E + x;
      index.push(o, o + 1, o + E + 1, o, o + E + 1, o + E);
    }
  }
  const bord = [(k) => k, (k) => cases * E + k, (k) => k * E, (k) => k * E + cases];
  bord.forEach((at, side) => {
    const first = E * E + side * E;
    for (let k = 0; k < cases; k++) {
      const a = at(k), b = at(k + 1), c = first + k, d = first + k + 1;
      if (side === 0 || side === 3) index.push(a, c, d, a, d, b);
      else index.push(a, d, c, a, b, d);
    }
  });
  const triangles = new THREE.BufferAttribute(new Uint16Array(index), 1);

  const tuiles = new Map();
  const libres = workers.map(() => 0);
  const origine = [0, 0, 0];
  const oeil = [0, 0, 0]; // caméra, repère de Mars
  const dir = [0, 0, 0];
  let tour = 0;
  let attente = [];
  let ferme = false;

  function noeud(face, niveau, i, j) {
    const cle = `${face}/${niveau}/${i}/${j}`;
    let t = tuiles.get(cle);
    if (!t) {
      const size = 2 / 2 ** niveau;
      versDirection(face, -1 + (i + 0.5) * size, -1 + (j + 0.5) * size, dir);
      const h = relief.sol(dir[0], dir[1], dir[2]);
      const c = dir.map((v) => v * (RAYON + h));
      const large = size * DEMI_FACE;
      t = { cle, face, niveau, i, j, large, centre: c, rayon: large * 0.72 + 1500 * Math.min(1, large / 40000), dir: [...dir], mesh: null, etat: 0, vu: 0 };
      tuiles.set(cle, t);
    }
    t.vu = tour;
    return t;
  }

  const ecart = (t) => Math.max(0, Math.hypot(t.centre[0] - oeil[0], t.centre[1] - oeil[1], t.centre[2] - oeil[2]) - t.rayon);

  function recevoir(w, { data }) {
    if (!data.cle) return;
    libres[w] -= 1;
    const t = tuiles.get(data.cle);
    if (!t || ferme) return;
    const r = data.tuile;
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(triangles);
    geometry.setAttribute("position", new THREE.BufferAttribute(r.position, 3));
    geometry.setAttribute("aExtra", new THREE.BufferAttribute(r.extra, 2));
    geometry.setAttribute("aGrid", new THREE.BufferAttribute(r.grid, 2));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r.radius * 1.02 + 50);
    const L = cases * 2 + 1;
    const normals = new THREE.DataTexture(r.normals, L, L, THREE.RGBAFormat, THREE.HalfFloatType);
    normals.magFilter = THREE.LinearFilter;
    normals.minFilter = THREE.LinearMipmapLinearFilter;
    normals.generateMipmaps = true;
    normals.anisotropy = 4;
    normals.needsUpdate = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    t.centre = r.centre;
    t.rayon = r.radius;
    const centre = new THREE.Vector3(...r.centre).divideScalar(RAYON);
    const lon = Math.atan2(-t.dir[2], t.dir[0]) / (2 * Math.PI);
    const grains = ECHELLES.map((m) => {
      const s = 2 ** (m - t.niveau);
      return new THREE.Vector4(mod1(t.i * s), mod1(t.j * s), s, 0);
    });
    const size = 2 / 2 ** t.niveau;
    const a0 = -1 + (t.i + 0.5) * size, b0 = -1 + (t.j + 0.5) * size;
    const p = (a, b) => new THREE.Vector3(...versDirection(t.face, a, b, [0, 0, 0]));
    const tu = p(a0 + size * 0.01, b0).sub(p(a0 - size * 0.01, b0)).normalize();
    const tv = p(a0, b0 + size * 0.01).sub(p(a0, b0 - size * 0.01)).normalize();
    mesh.onBeforeRender = () => {
      u.uCentre.value.copy(centre);
      u.uMorph.value = t.niveau ? t.large * 2 * PRES : 1e12;
      u.uNormal.value = normals;
      u.uLon.value.x = lon;
      u.uTu.value.copy(tu);
      u.uTv.value.copy(tv);
      grains.forEach((g, k) => u.uGrain.value[k].copy(g));
      material.uniformsNeedUpdate = true;
    };
    globe.add(mesh);
    t.mesh = mesh;
    t.normals = normals;
    t.etat = 2;
  }
  workers.forEach((w, k) => { w.onmessage = (e) => recevoir(k, e); });

  function jeter(t) {
    if (t.mesh) {
      globe.remove(t.mesh);
      t.mesh.geometry.index = null; // partagé
      t.mesh.geometry.dispose();
      t.normals.dispose();
    }
    tuiles.delete(t.cle);
  }

  const montrer = [];
  function choisir(t) {
    const d = ecart(t);
    // Derrière l'horizon : inutile (le plus haut sommet dépasse de 21 km)
    const r = Math.hypot(...oeil);
    const horizon = Math.sqrt(Math.max(0, r * r - RAYON * RAYON)) + 420000;
    if (t.niveau > 2 && d > horizon) return true;
    if (t.etat === 0) attente.push([t, d / t.large]);
    if (t.niveau < NIVEAU_MAX && d < t.large * PRES) {
      const fils = [];
      for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) fils.push(noeud(t.face, t.niveau + 1, t.i * 2 + p, t.j * 2 + q));
      if (fils.every((f) => f.etat === 2)) { fils.forEach(choisir); return true; }
      fils.forEach((f) => { if (f.etat === 0) attente.push([f, ecart(f) / f.large]); });
    }
    if (t.etat === 2) montrer.push(t);
    return t.etat === 2;
  }

  const terrain = {
    relief, air, material, ciel, uniforms: u,
    /** Tuiles encore attendues au dernier passage. */
    get manque() { return attente.length + libres.reduce((a, b) => a + b, 0); },
    /** `o` : point de Mars placé à l'origine de la scène ; `camera` : déjà posée, relative à ce point. */
    update(o, camera, dt) {
      tour += 1;
      origine[0] = o[0]; origine[1] = o[1]; origine[2] = o[2];
      oeil[0] = o[0] + camera.position.x; oeil[1] = o[1] + camera.position.y; oeil[2] = o[2] + camera.position.z;
      const r = Math.hypot(...oeil);
      u.uUp.value.set(oeil[0] / r, oeil[1] / r, oeil[2] / r);
      u.uAlt.value = r - RAYON;
      ciel.material.uniforms.uTime.value += dt;
      attente = [];
      montrer.length = 0;
      for (let f = 0; f < 6; f++) choisir(noeud(f, 0, 0, 0));
      globe.children.forEach((m) => { m.visible = false; });
      montrer.forEach((t) => {
        t.mesh.visible = true;
        t.mesh.position.set(t.centre[0] - o[0], t.centre[1] - o[1], t.centre[2] - o[2]);
        t.mesh.updateMatrix();
        t.mesh.matrixWorldNeedsUpdate = true;
      });
      // Les plus grossières d'abord, puis les plus proches
      attente.sort((a, b) => a[0].niveau - b[0].niveau || a[1] - b[1]);
      for (const [t] of attente) {
        const w = libres.indexOf(Math.min(...libres));
        if (libres[w] >= 2) break;
        if (t.etat) continue;
        t.etat = 1;
        libres[w] += 1;
        workers[w].postMessage({ cle: t.cle, face: t.face, niveau: t.niveau, i: t.i, j: t.j });
      }
      if (tour % 30 === 0 && tuiles.size > (leger ? 420 : 900)) {
        [...tuiles.values()].filter((t) => t.etat !== 1 && t.niveau > 2 && tour - t.vu > 240).sort((a, b) => a.vu - b.vu).slice(0, 80).forEach(jeter);
      }
    },
    /** Repart d'un autre endroit : rien de vieux à l'écran. */
    get pret() { return attente.length === 0; },
    fermer() {
      ferme = true;
      workers.forEach((w) => w.terminate());
      [...tuiles.values()].forEach(jeter);
      [u.uRelief.value, u.uDetail.value, blanc].forEach((t) => t.dispose());
      material.dispose();
      ciel.geometry.dispose();
      ciel.material.dispose();
      scene.remove(globe, ciel);
    },
  };
  return terrain;
}
