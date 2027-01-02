/**
 * Le disque de gaz et de poussière d'une étoile naissante, vu en lumière diffusée :
 * une cavité près de l'étoile, un anneau brillant, puis un voile qui s'éteint.
 * Rayons en unités astronomiques (destinations.json), ou en « unit » UA pour les petits disques.
 */
import * as THREE from "three";
import { UA } from "./Echelle.js";

export function buildDustDisc({ inner, bright, edge, outer, color, hot, unit = 1, strength = 1 }) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uRadii: { value: new THREE.Vector4(inner, bright, edge, outer) },
      uColor: { value: new THREE.Color(color) },
      uHot: { value: new THREE.Color(hot) },
      uStrength: { value: strength },
    },
    vertexShader: `
      attribute vec2 polar;
      varying vec2 vPos;
      varying vec3 vView;
      varying vec3 vUp;
      void main() {
        vPos = polar;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz * 1e-8;
        vUp = normalMatrix * vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec4 uRadii;
      uniform vec3 uColor;
      uniform vec3 uHot;
      uniform float uStrength;
      varying vec3 vView;
      varying vec3 vUp;
      varying vec2 vPos; // position dans le disque, en UA
      float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        float r = length(vPos);
        float a = atan(vPos.y, vPos.x);
        // La rotation étire la poussière en filets enroulés
        float w = a + 2.2 * log(max(r, 1.0));
        vec3 q = vec3(cos(w), sin(w), 0.0) * 2.4;
        float n = noise(q + vec3(0.0, 0.0, r * 0.55)) * 0.55
                + noise(q * 2.3 + vec3(0.0, 0.0, r * 1.7)) * 0.3
                + noise(q * 4.7 + vec3(0.0, 0.0, r * 4.1)) * 0.15;
        float arms = 0.5 + 0.5 * cos(2.0 * a + 5.0 * log(max(r, 1.0)));
        float ring = smoothstep(uRadii.x, uRadii.y, r) * (1.0 - smoothstep(uRadii.z * 0.86, uRadii.z * 1.12, r));
        float veil = smoothstep(uRadii.x, uRadii.z, r) * pow(1.0 - smoothstep(uRadii.z * 0.7, uRadii.w, r), 1.6);
        float dust = ring * (0.35 + 0.85 * n) * (0.75 + 0.35 * arms) + veil * 0.3 * (0.25 + n) * (0.6 + 0.6 * arms);
        // Sans épaisseur, le disque vu par la tranche couperait le ciel d'un trait : il s'y efface
        float tilt = smoothstep(0.0, 0.42, abs(dot(normalize(vView), normalize(vUp))));
        vec3 c = mix(uColor, uHot, (1.0 - smoothstep(uRadii.x, uRadii.z, r)) * 0.8);
        gl_FragColor = vec4(c, clamp(dust * 0.62 * uStrength, 0.0, 0.85) * tilt);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geometry = new THREE.RingGeometry(inner * 0.9 * unit * UA, outer * unit * UA, 256, 12);
  // Le même plan, en UA (ou en « unit ») : des nombres assez petits pour la précision des téléphones
  const at = geometry.attributes.position;
  const polar = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) polar.set([at.getX(i) / (UA * unit), at.getY(i) / (UA * unit)], i * 2);
  geometry.setAttribute("polar", new THREE.BufferAttribute(polar, 2));
  geometry.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geometry, material);
}
