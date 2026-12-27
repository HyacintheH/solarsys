// Éruptions solaires : arcs de plasma (protubérances) et, de temps en temps, une éjection de matière.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);

const ARC_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAGMENT = `
  uniform float uTime;
  uniform float uFade;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    // Le plasma coule le long de l'arc
    float flow = noise(vec2(vUv.x * 14.0 - uTime * 1.6 + uSeed, vUv.y * 4.0));
    float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
    float apex = sin(vUv.x * 3.14159);
    vec3 col = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.22, 0.03), apex);
    float a = uFade * (0.25 + 0.95 * flow * flow) * (0.55 + 0.45 * ends);
    gl_FragColor = vec4(col * (1.1 + flow), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const random = (a, b) => a + Math.random() * (b - a);
const randomDirection = (v) => v.set(random(-1, 1), random(-0.8, 0.8), random(-1, 1)).normalize();

function dotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createSunActivity(radius) {
  const group = new THREE.Group();
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

  // Chaque protubérance : trois filaments voisins, posés sur la surface
  const arcs = Array.from({ length: 16 }, () => {
    const holder = new THREE.Group();
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uSeed: { value: random(0, 100) } },
      vertexShader: ARC_VERTEX,
      fragmentShader: ARC_FRAGMENT,
      ...additive,
    });
    const width = radius * random(0.16, 0.5);
    const height = width * random(0.55, 1.05);
    for (let i = 0; i < 3; i++) {
      const w = width * random(0.8, 1.15);
      const h = height * random(0.75, 1.15);
      const z = radius * random(-0.025, 0.025);
      const curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(-w / 2, 0, z), new THREE.Vector3(-w * 0.8, h * 1.33, z * 2),
        new THREE.Vector3(w * 0.8, h * 1.33, -z), new THREE.Vector3(w / 2, 0, z));
      holder.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, radius * random(0.006, 0.016), 5), material));
    }
    group.add(holder);
    return { holder, material, age: 0, life: 1 };
  });

  const direction = new THREE.Vector3();
  function spawn(arc) {
    randomDirection(direction);
    arc.holder.position.copy(direction).multiplyScalar(radius * 0.99);
    arc.holder.quaternion.setFromUnitVectors(UP, direction);
    arc.holder.rotateY(random(0, Math.PI * 2));
    arc.age = 0;
    arc.life = random(7, 16);
  }
  arcs.forEach((arc) => { spawn(arc); arc.age = random(0, arc.life); });

  // Grande éjection : un panache de particules qui s'échappe puis se dissipe
  const COUNT = 900;
  const positions = new Float32Array(COUNT * 3);
  const velocities = new Float32Array(COUNT * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const plume = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xffa23a, size: radius * 0.085, map: dotTexture(), opacity: 0, ...additive,
  }));
  plume.frustumCulled = false;
  group.add(plume);
  const PLUME_LIFE = 6;
  let plumeAge = PLUME_LIFE;
  let wait = 3;
  const axis = new THREE.Vector3();
  const v = new THREE.Vector3();

  function erupt() {
    randomDirection(axis);
    for (let i = 0; i < COUNT; i++) {
      randomDirection(v).multiplyScalar(0.3 * Math.random()).add(axis).normalize();
      v.toArray(positions, i * 3);
      positions[i * 3] *= radius;
      positions[i * 3 + 1] *= radius;
      positions[i * 3 + 2] *= radius;
      v.multiplyScalar(radius * random(0.06, 0.3)).toArray(velocities, i * 3);
    }
    plumeAge = 0;
  }

  function update(dt) {
    for (const arc of arcs) {
      arc.age += dt;
      if (arc.age > arc.life) spawn(arc);
      const x = arc.age / arc.life;
      const grow = 0.35 + 0.65 * Math.min(1, x * 2.2) + 0.25 * Math.max(0, x - 0.7);
      arc.holder.scale.set(1, grow, 1);
      arc.material.uniforms.uTime.value += dt;
      arc.material.uniforms.uFade.value = Math.min(1, x * 5) * Math.min(1, (1 - x) * 3);
    }
    if (plumeAge < PLUME_LIFE) {
      plumeAge += dt;
      for (let i = 0; i < COUNT * 3; i++) positions[i] += velocities[i] * dt;
      geometry.attributes.position.needsUpdate = true;
      plume.material.opacity = Math.sqrt(Math.max(0, 1 - plumeAge / PLUME_LIFE));
    } else if ((wait -= dt) <= 0) {
      erupt();
      wait = random(4, 10);
    }
  }

  return { group, update };
}
