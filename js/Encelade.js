/**
 * Encelade de près : sphère plus fine, grain de la glace, les quatre « rayures de tigre » et leurs
 * geysers au pôle Sud. Posé seulement quand un voyage commenté s'y rend.
 */
import * as THREE from "three";
import { loadGen } from "./TextureLibrary.js";

const STRIPES = 4;
const PER_STRIPE = 2600;

// Dans le repère de la lune (rayon 1), le pôle Sud est en -y. Les fractures sont à peu près
// parallèles, longues de 135 km environ et espacées de 35 km (rayon : 252 km).
function stripePoint(stripe, s, out) {
  const x = (s - 0.5) * 0.54;
  const z = (stripe - (STRIPES - 1) / 2) * 0.14 + Math.sin(s * 7 + stripe * 2.3) * 0.012;
  return out.set(x, -Math.sqrt(1 - x * x - z * z), z);
}

function makePlumes(radius) {
  const count = STRIPES * PER_STRIPE;
  const origin = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  const point = new THREE.Vector3();
  // Les jets sortent de points chauds plutôt que d'un rideau régulier
  const vents = Array.from({ length: STRIPES }, () => Array.from({ length: 7 }, Math.random));
  for (let i = 0; i < count; i++) {
    const stripe = i % STRIPES;
    const vent = vents[stripe][Math.floor(Math.random() * 7)];
    const s = Math.random() < 0.7 ? vent + (Math.random() - 0.5) * 0.03 : Math.random();
    stripePoint(stripe, THREE.MathUtils.clamp(s, 0, 1), point).multiplyScalar(radius);
    origin.set([point.x, point.y, point.z], i * 3);
    seed.set([Math.random(), Math.random() - 0.5, Math.random() - 0.5, Math.random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(origin, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uRadius: { value: radius },
      uHeight: { value: 600 },
      uSun: { value: new THREE.Vector3(1, 0, 0) }, // vers le Soleil, repère de la caméra
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime, uRadius, uHeight;
      uniform vec3 uSun;
      varying float vAlpha;
      void main() {
        float age = fract(seed.x + uTime * (0.05 + seed.w * 0.05));
        float reach = uRadius * (0.4 + seed.w * seed.w * 2.1);
        vec3 up = normalize(position);
        vec3 spread = vec3(seed.y, 0.0, seed.z) * (0.12 + age * 0.35);
        vec3 p = position + (up + spread) * reach * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        // La glace fine diffuse vers l'avant : les panaches s'illuminent quand on regarde vers le Soleil
        float forward = max(dot(normalize(mv.xyz), uSun), 0.0);
        vAlpha = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.05, age) * (0.1 + 0.9 * pow(forward, 2.0));
        gl_PointSize = clamp(uRadius * (0.015 + age * 0.14) * uHeight / -mv.z, 1.0, 90.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d) * vAlpha * uOpacity * 0.075;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

// Retouches du matériau : grain de glace sous la résolution de la carte, et fractures bleutées
function frost(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vIce;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIce = normalize(position);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vIce;
        float iceHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float iceNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(iceHash(i), iceHash(i + vec3(1,0,0)), f.x), mix(iceHash(i + vec3(0,1,0)), iceHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(iceHash(i + vec3(0,0,1)), iceHash(i + vec3(1,0,1)), f.x), mix(iceHash(i + vec3(0,1,1)), iceHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        float grain = iceNoise(vIce * 60.0) * 0.6 + iceNoise(vIce * 170.0) * 0.4;
        diffuseColor.rgb *= 0.9 + grain * 0.2;
        float stripe = 0.0;
        if (vIce.y < -0.85) {
          float s = vIce.x / 0.54 + 0.5;
          for (int i = 0; i < ${STRIPES}; i++) {
            float z = (float(i) - ${((STRIPES - 1) / 2).toFixed(1)}) * 0.14 + sin(s * 7.0 + float(i) * 2.3) * 0.012;
            float d = abs(vIce.z - z + (iceNoise(vIce * 45.0) - 0.5) * 0.016);
            stripe = max(stripe, (1.0 - smoothstep(0.008, 0.032, d)) * smoothstep(-0.02, 0.08, s) * (1.0 - smoothstep(0.92, 1.02, s)));
          }
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.24, 0.55, 0.78), stripe);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance *= mix(vec3(1.0), vec3(0.45, 0.7, 0.85), stripe) * 0.25;`);
  };
  material.customProgramCacheKey = () => "encelade";
  material.needsUpdate = true;
}

export function createEncelade(satellite, { carte }) {
  const { mesh, radius } = satellite;
  mesh.geometry.dispose();
  mesh.geometry = new THREE.SphereGeometry(radius, 192, 128);
  frost(mesh.material);
  // Carte haute définition si elle a été préparée (tools/textures_voyages.py), sinon l'actuelle
  if (carte) loadGen(carte).then((tex) => {
    if (!tex) return;
    mesh.material.map = mesh.material.emissiveMap = tex;
    mesh.material.needsUpdate = true;
  });
  const plumes = makePlumes(radius);
  mesh.add(plumes);
  const sun = new THREE.Vector3();
  return {
    update(dt, camera, height) {
      const u = plumes.material.uniforms;
      u.uTime.value += dt;
      u.uHeight.value = height;
      mesh.getWorldPosition(sun).negate().normalize(); // le Soleil est à l'origine
      u.uSun.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    },
  };
}
