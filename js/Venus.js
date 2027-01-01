/**
 * Vénus : nuages d'acide qui filent, relief au terminateur, lueur du sol brûlant côté nuit,
 * et vue radar (carte de Magellan) qui balaie le disque pendant la visite guidée.
 */
import * as THREE from "three";
import { loadGen } from "./TextureLibrary.js";

const VERTEX = `
  varying vec2 vUv;
  varying vec3 vDir, vNormalW, vPosW, vViewW, vNormalV, vEast;
  void main() {
    vUv = uv;
    vDir = normalize(position);
    vPosW = (modelMatrix * vec4(position, 1.0)).xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vEast = mat3(modelMatrix) * vec3(position.z, 0.0, -position.x);
    vNormalV = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewW = -(mv.xyz * mat3(viewMatrix));
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = `
  uniform sampler2D uClouds, uRadar, uBump;
  uniform float uTime, uSweep, uHasRadar;
  varying vec2 vUv;
  varying vec3 vDir, vNormalW, vPosW, vViewW, vNormalV, vEast;

  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return noise(p) * 0.52 + noise(p * 2.1 + 3.1) * 0.27 + noise(p * 4.3 + 7.7) * 0.14 + noise(p * 8.7) * 0.07; }
  vec3 spin(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }

  // Épaisseur des nuages, de 0 (creux sombre, absorbant) à 1 (voile clair)
  float clouds(vec3 d, vec2 uv) {
    float lat = abs(d.y);
    vec3 warp = vec3(noise(d * 3.0 + uTime * 0.012), noise(d * 3.0 + 9.0 - uTime * 0.01), 0.0) - 0.5;
    float map = texture2D(uClouds, uv + warp.xy * vec2(0.016, 0.012)).g;
    map = smoothstep(0.36, 0.76, map);
    // Filaments étirés par les vents, rabattus vers les pôles en chevrons
    vec3 q = spin(d, lat * lat * 1.5);
    float veil = fbm(vec3(q.x * 2.6, q.y * 11.0, q.z * 2.6) + warp * 2.4);
    float fine = fbm(vec3(q.x * 9.0, q.y * 42.0, q.z * 9.0) + veil * 3.0);
    float c = map * 0.62 + (veil - 0.5) * 0.85 + (fine - 0.5) * 0.34 + 0.2;
    return mix(c, 0.82 + (fine - 0.5) * 0.3, smoothstep(0.72, 0.95, lat) * 0.75);
  }

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 sun = normalize(-vPosW);
    vec3 view = normalize(vViewW);
    // Les nuages font le tour de la planète bien plus vite que le sol
    float turn = uTime * 0.006;
    vec3 d = spin(normalize(vDir), turn);
    vec2 uv = vec2(vUv.x + turn / 6.28318, vUv.y);

    vec3 col = vec3(0.0);
    float front = vNormalV.x + (noise(vDir * 9.0) - 0.5) * 0.07;
    float a = mix(-1.15, 1.15, clamp(uSweep, 0.0, 1.0));
    float b = mix(-1.15, 1.15, clamp(uSweep - 1.0, 0.0, 1.0));
    float radar = uHasRadar * (1.0 - smoothstep(a - 0.05, a, front)) * smoothstep(b - 0.05, b, front);

    if (radar < 0.999) {
      float c = clouds(d, uv);
      vec3 east = normalize(vEast);
      vec3 north = cross(n, east);
      float e = 0.011;
      float dx = clouds(spin(d, e), uv + vec2(e / 6.28318, 0.0)) - c;
      float dy = clouds(normalize(d + vec3(0.0, e, 0.0)), uv + vec2(0.0, e / 3.14159)) - c;
      vec3 bumped = normalize(n - (east * dx + north * dy) * 1.5);
      float flat_ = dot(n, sun);
      float lit = dot(bumped, sun);
      // Du brun soufré à la crème
      vec3 tone = mix(vec3(0.36, 0.145, 0.035), vec3(0.8, 0.45, 0.15), smoothstep(0.1, 0.5, c));
      tone = mix(tone, vec3(1.0, 0.76, 0.42), smoothstep(0.42, 0.86, c));
      tone = mix(tone, vec3(1.0, 0.91, 0.7), smoothstep(0.82, 1.2, c));
      float day = smoothstep(-0.1, 0.16, flat_);
      float light = max(mix(flat_, lit, 0.85), 0.0) * 0.98 + 0.035;
      col = tone * light * day;
      // Couchant : la lumière rasante traverse des centaines de kilomètres de brume
      float dusk = exp(-pow((flat_ - 0.05) / 0.085, 2.0));
      col += vec3(0.8, 0.26, 0.05) * dusk * (0.06 + 0.2 * c);
      // Nuit : le sol à 465 °C rougeoie faiblement là où les nuages s'amincissent
      float ground = uHasRadar > 0.5 ? texture2D(uRadar, vUv).r : 0.6;
      float thin = smoothstep(0.85, 0.15, c);
      col += vec3(0.17, 0.021, 0.004) * (1.0 - day) * (0.02 + thin * thin * 0.5) * (1.3 - ground);
      // Limbe laiteux
      float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);
      col += vec3(1.0, 0.8, 0.46) * rim * 0.4 * smoothstep(-0.2, 0.35, flat_);
    }
    if (radar > 0.001) {
      // Le radar voit aussi bien la nuit que le jour : éclairage propre à l'instrument
      vec2 px = vec2(1.0 / 1024.0, 1.0 / 512.0);
      float h = texture2D(uBump, vUv).r;
      float sx = texture2D(uBump, vUv + vec2(px.x, 0.0)).r - h;
      float sy = texture2D(uBump, vUv + vec2(0.0, px.y)).r - h;
      float grain = fbm(vDir * 70.0);
      float shade = clamp(0.95 - sx * 3.2 - sy * 2.2 + (grain - 0.5) * 0.5, 0.25, 1.9);
      vec3 ground = texture2D(uRadar, vUv).rgb;
      ground = pow(ground, vec3(1.15, 1.25, 1.3)) * shade * 1.5;
      float face = max(dot(n, view), 0.0);
      ground *= 0.25 + 0.85 * pow(face, 0.6);
      col = mix(col, ground, radar);
    }
    // Front du balayage
    float line = uHasRadar * (exp(-pow((front - a + 0.02) / 0.016, 2.0)) * step(0.001, uSweep) * step(uSweep, 0.999)
      + exp(-pow((front - b + 0.02) / 0.016, 2.0)) * step(1.001, uSweep) * step(uSweep, 1.999));
    col += vec3(0.35, 0.95, 1.0) * line * 0.9;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Matériau de Vénus. setMap() pose la carte des nuages ; loadRadar() charge celle du sol ; sweep() la dévoile. */
export function makeVenus(clouds) {
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const uniforms = {
    uClouds: { value: null }, uRadar: { value: black }, uBump: { value: black },
    uTime: { value: 40 }, uSweep: { value: 0 }, uHasRadar: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const setMap = (tex) => {
    if (!tex) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    uniforms.uClouds.value = tex;
  };
  setMap(clouds);
  let radar = null;
  material.userData = {
    setMap,
    tick: (dt) => { uniforms.uTime.value += dt; },
    loadRadar() {
      const loader = new THREE.TextureLoader();
      radar ||= Promise.all(["venusmap.jpg", "venusbump.jpg"].map((f) => loader.loadAsync(`img/planisphere/${f}`))).then(([map, bump]) => {
        map.colorSpace = THREE.SRGBColorSpace;
        for (const tex of [map, bump]) { tex.anisotropy = 8; tex.wrapS = THREE.RepeatWrapping; }
        uniforms.uRadar.value = map;
        uniforms.uBump.value = bump;
        uniforms.uHasRadar.value = 1;
      }).catch(() => { radar = null; });
      return radar;
    },
    /** 0 : nuages ; 1 : sol entièrement dévoilé ; 2 : nuages revenus. */
    sweep: (value) => { uniforms.uSweep.value = value; },
  };
  return material;
}

export const loadVenus = (size = "low/") => loadGen(`planets/${size}venus`);
