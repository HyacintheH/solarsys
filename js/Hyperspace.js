import * as THREE from "three";

// Saut hyperespace : une bulle autour de la caméra dessine les étoiles qui s'étirent,
// l'éclair du saut puis le tunnel. Elle masque le décor : le vaisseau change d'endroit dessous.
const RADIUS = 110;
const AHEAD = 100; // centre décalé vers l'avant : la bulle est triée derrière les flammes du vaisseau

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position + vec3(0.0, 0.0, -${AHEAD.toFixed(1)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vDir;
  uniform float uTime;
  uniform float uStretch; // 0 : points, 1 : traits qui traversent l'écran
  uniform float uStars;
  uniform float uTunnel;
  uniform float uFlash;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 a = i.xy + i.z * 37.0, b = a + 37.0;
    float x0 = mix(mix(hash(a), hash(a + vec2(1, 0)), f.x), mix(hash(a + vec2(0, 1)), hash(a + vec2(1, 1)), f.x), f.y);
    float x1 = mix(mix(hash(b), hash(b + vec2(1, 0)), f.x), mix(hash(b + vec2(0, 1)), hash(b + vec2(1, 1)), f.x), f.y);
    return mix(x0, x1, f.z);
  }

  // Une couronne d'étoiles : chaque rayon porte un trait qui file du centre vers les bords
  float streaks(float angle, float u, float sinT, float count, float seed, float speed) {
    float a = (angle / 6.2831853 + 0.5) * count;
    float id = floor(a);
    float rnd = hash(vec2(id, seed));
    float across = abs(fract(a) - 0.5) / count * 6.2831853 * sinT;
    float along = fract(u * 0.32 + rnd * 7.0 - uTime * speed * (0.6 + rnd * 0.8));
    float len = mix(0.006, 0.75, uStretch * (0.5 + 0.5 * rnd));
    float body = smoothstep(1.0 - len, 1.0, along) * smoothstep(1.0, 0.995, along);
    float thick = mix(0.0016, 0.0032, hash(vec2(id, seed + 3.0)));
    return body * smoothstep(thick, thick * 0.25, across) * step(0.35, rnd);
  }

  void main() {
    vec3 d = normalize(vDir);
    float sinT = max(length(d.xy), 0.0001);
    float theta = atan(sinT, -d.z);
    float angle = atan(d.y, d.x);
    float u = log(tan(clamp(theta, 0.002, 3.13) * 0.5));

    float s = streaks(angle, u, sinT, 170.0, 1.0, 0.9)
            + streaks(angle, u, sinT, 290.0, 2.0, 0.6)
            + streaks(angle, u, sinT, 90.0, 5.0, 1.4);
    s *= uStars * smoothstep(0.015, 0.12, theta);

    // Tunnel : nappes bleutées qui filent vers l'arrière en s'enroulant
    float z = -u * 1.5 + uTime * 3.2;
    float w = angle + z * 0.22;
    vec3 q = vec3(cos(w) * 2.6, sin(w) * 2.6, z);
    float n = noise(q) * 0.6 + noise(q * vec3(2.7, 2.7, 0.9) + 9.0) * 0.4;
    float veins = pow(1.0 - abs(noise(q * vec3(1.9, 1.9, 0.45) + 21.0) * 2.0 - 1.0), 5.0);
    vec3 tunnel = mix(vec3(0.001, 0.004, 0.03), vec3(0.012, 0.07, 0.36), smoothstep(0.3, 0.8, n));
    tunnel += vec3(0.16, 0.42, 1.0) * veins * 0.3;
    tunnel *= 0.45 + 0.75 * smoothstep(2.4, 0.3, theta);
    tunnel += vec3(0.75, 0.9, 1.0) * exp(-theta * 13.0) * 1.5; // lumière au bout

    vec3 starColor = mix(vec3(0.72, 0.86, 1.0), vec3(1.0), 0.4) * s * 1.5;
    vec3 color = tunnel * uTunnel + starColor + vec3(0.85, 0.94, 1.0) * uFlash * 1.6;
    float alpha = clamp(max(max(uTunnel, uFlash), s), 0.0, 1.0);
    gl_FragColor = vec4(color / max(alpha, 0.001), alpha);
  }
`;

const ramp = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

export class Hyperspace {
  constructor(scene) {
    this.time = 0;
    this.flash = 0;
    this.lastPhase = null;
    // Animations réduites demandées par le visiteur : pas d'éclair
    this.calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.uniforms = {
      uTime: { value: 0 },
      uStretch: { value: 0 },
      uStars: { value: 0 },
      uTunnel: { value: 0 },
      uFlash: { value: 0 },
    };
    const geometry = new THREE.SphereGeometry(RADIUS, 48, 32);
    geometry.translate(0, 0, AHEAD);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this._offset = new THREE.Vector3();
  }

  /** À appeler après le placement de la caméra. Renvoie l'éclat (0 à 1) pour le halo lumineux. */
  update(dt, ship, camera, active) {
    const phase = active && ship.isWarping ? ship.warpPhase : null;
    if (phase !== this.lastPhase) {
      if (phase === "tunnel") this.flash = this.calm ? 0 : 1;
      else if (phase === "exit") this.flash = this.calm ? 0 : 0.8;
      this.lastPhase = phase;
    }
    this.flash = Math.max(0, this.flash - dt * 3.2);

    const u = this.uniforms;
    const k = ship.warpPhaseT;
    if (phase === "charge") {
      u.uStars.value = ramp(k, 0.1, 0.5);
      u.uStretch.value = Math.pow(k, 2.6);
      u.uTunnel.value = 0;
      this.time += dt * (0.05 + Math.pow(k, 4) * 1.6);
    } else if (phase === "tunnel") {
      u.uStars.value = 0.5;
      u.uStretch.value = 1;
      u.uTunnel.value = 1;
      this.time += dt * 1.5;
    } else if (phase === "exit") {
      u.uStars.value = 1 - ramp(k, 0, 0.55);
      u.uStretch.value = 1 - ramp(k, 0, 0.5);
      u.uTunnel.value = 1 - ramp(k, 0, 0.16);
      this.time += dt * 1.2;
    } else {
      u.uStars.value = 0;
      u.uTunnel.value = 0;
    }
    u.uTime.value = this.time;
    u.uFlash.value = this.flash * this.flash;

    this.mesh.material.depthWrite = phase === "tunnel"; // rien du décor ne transparaît
    this.mesh.visible = !!phase || this.flash > 0.01;
    if (this.mesh.visible) {
      this.mesh.quaternion.copy(ship.group.quaternion);
      this._offset.set(0, 0, -AHEAD).applyQuaternion(ship.group.quaternion);
      this.mesh.position.copy(camera.position).add(this._offset);
    }
    document.body.classList.toggle("hyperspace", !!phase);
    return u.uFlash.value;
  }
}
