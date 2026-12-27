// Ce que l'on ressent : voile de gaz dans les nébuleuses, turbulences près des objets agités.
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { t } from "./i18n.js";

const { smoothstep, clamp } = THREE.MathUtils;

// Voile plein écran : le bruit est lu le long du regard, il reste donc en place quand on tourne
const FOG = {
  uniforms: {
    tDiffuse: { value: null },
    uDensity: { value: 0 },
    uColorA: { value: new THREE.Color() },
    uColorB: { value: new THREE.Color() },
    uRot: { value: new THREE.Matrix3() },
    uTan: { value: new THREE.Vector2(1, 1) },
    uFlow: { value: new THREE.Vector3() },
    uFlash: { value: 0 },
    uClear: { value: 0.45 },
    uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uDensity, uFlash, uClear;
    uniform vec3 uColorA, uColorB, uFlow, uFlashDir;
    uniform mat3 uRot;
    uniform vec2 uTan;
    varying vec2 vUv;

    float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x){
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.13 + 7.1; a *= 0.5; } return v; }

    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 rd = normalize(uRot * vec3((vUv * 2.0 - 1.0) * uTan, -1.0));
      // Deux couches à des vitesses différentes : la parallaxe donne l'épaisseur
      float far = fbm(rd * 2.6 + uFlow * 0.35);
      float near = fbm(rd * 5.0 + uFlow + far * 1.6);
      float cloud = smoothstep(0.3, 0.8, near * 0.65 + far * 0.45);
      float dust = smoothstep(0.48, 0.72, fbm(rd * 3.4 - uFlow * 0.6 + 19.0));
      vec3 gas = mix(uColorA, uColorB, smoothstep(0.35, 0.7, far)) * (0.04 + 0.34 * cloud);
      gas *= 1.0 - 0.75 * dust;
      // Le vaisseau, au centre un peu bas, reste lisible
      float clear = mix(uClear, 1.0, smoothstep(0.08, 0.5, length((vUv - vec2(0.5, 0.42)) * vec2(1.4, 1.8))));
      float a = clamp(uDensity * (0.3 + 0.55 * cloud + 0.25 * dust) * clear, 0.0, 0.9);
      vec3 col = mix(base.rgb, gas, a);
      // Éclair lointain qui illumine le gaz par l'intérieur
      col += mix(uColorB, vec3(1.0), 0.4) * uFlash * pow(max(dot(rd, uFlashDir), 0.0), 6.0) * (0.2 + cloud) * uDensity;
      gl_FragColor = vec4(col, base.a);
    }`,
};

const BOX = 320; // côté du cube de volutes qui entoure la caméra

function puffTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.random() * 34;
    const r = 10 + Math.random() * 22;
    const x = 64 + Math.cos(a) * d;
    const y = 64 + Math.sin(a) * d;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

export class Atmosphere {
  constructor(scene, composer, { mobile = false } = {}) {
    this.calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.pass = new ShaderPass(FOG);
    this.pass.enabled = false;
    composer.insertPass(this.pass, 1); // avant le halo lumineux

    this.density = 0;
    this.level = 0; // force des turbulences, de 0 à 1
    this.clock = 0;
    this.flash = 0;
    this.nextFlash = 2;
    this.velocity = new THREE.Vector3();
    this.previous = null;
    this.step = new THREE.Vector3();

    const map = puffTexture();
    this.puffs = [...Array(mobile ? 22 : 46)].map((_, i) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false }));
      sprite.scale.setScalar(35 + Math.random() * 75);
      sprite.userData.offset = new THREE.Vector3().randomDirection().multiplyScalar(30 + Math.random() * BOX * 0.45);
      sprite.material.rotation = Math.random() * Math.PI * 2;
      sprite.userData.second = i % 2 === 1;
      sprite.visible = false;
      scene.add(sprite);
      return sprite;
    });

    this.warning = document.createElement("div");
    this.warning.id = "turbulence-warning";
    this.warning.className = "game-ui hidden";
    this.warning.textContent = t("⚠ TURBULENCES", "⚠ TURBULENCE");
    document.getElementById("world").append(this.warning);
    this.alarm = false; // à bord seulement
    this.cabin = null;
  }

  reset() {
    this.density = this.level = 0;
    this.previous = null;
    this.pass.enabled = false;
    this.puffs.forEach((p) => { p.visible = false; });
    this.warning.classList.add("hidden");
    this._cabin(false, 0, 0);
  }

  /** Cherche la nébuleuse traversée et la plus forte source de secousses autour de `at`. */
  _sense(at, pois, planets) {
    let density = 0;
    let nebula = null;
    let shake = 0;
    for (const poi of pois) {
      const { category, visualRadius: r = 2000 } = poi.data;
      const d = at.distanceTo(poi.mesh.position) / r;
      if (category === "nebula" || category === "remnant") {
        const inside = 1 - smoothstep(d, 0.35, 1.5);
        if (inside <= density) continue;
        // Nébuleuse en volume : le gaz se voit déjà, le voile et les secousses suivent sa densité réelle
        const local = poi.densityAt?.(at);
        if (local) {
          density = 0.3 * local.gas + 0.65 * local.solid;
          nebula = poi.data;
          const beat = category === "remnant" ? 0.7 + 0.6 * Math.max(0, Math.sin(this.clock * 11)) ** 4 : 1;
          shake = Math.max(shake, Math.min(1, (0.45 * local.gas + 0.9 * local.solid) * beat));
          continue;
        }
        density = inside;
        nebula = poi.data;
        // Le reste de supernova cogne au rythme de son pulsar
        const pulsar = category === "remnant" ? 0.55 + 0.45 * Math.max(0, Math.sin(this.clock * 11)) ** 4 : 0.45;
        shake = Math.max(shake, inside * pulsar);
      } else if (category === "blackhole") {
        shake = Math.max(shake, 1 - smoothstep(d, 1.3, 3.5));
      } else if (category === "comet") {
        shake = Math.max(shake, 0.6 * (1 - smoothstep(d, 1.5, 6)));
      }
    }
    for (const planet of planets) {
      const name = planet.data.name;
      const force = name === "sun" ? 0.85 : ["jupiter", "saturn", "uranus", "neptune"].includes(name) ? 0.45 : 0;
      if (!force) continue;
      const d = at.distanceTo(planet.mesh.position) / planet.visualRadius;
      shake = Math.max(shake, force * (1 - smoothstep(d, 1.6, name === "sun" ? 4.5 : 3.5)));
    }
    return { density, nebula, shake };
  }

  /** `piloting` : la caméra suit le vaisseau, on peut la secouer. */
  update(dt, { camera, ship, pois, planets, piloting, aboard }) {
    this.clock += dt;
    const at = piloting ? ship.group.position : camera.position;
    const warping = piloting && ship.isWarping;
    const sensed = warping ? { density: 0, nebula: null, shake: 0 } : this._sense(at, pois, planets);
    const ease = 1 - Math.exp(-dt * (warping ? 8 : 2.5));
    this.density += (sensed.density - this.density) * ease;
    this.level += (sensed.shake - this.level) * ease;
    if (sensed.nebula) this.nebula = sensed.nebula;

    // Défilement : suit la caméra, plafonné pour ne pas scintiller au turbo
    this.step.set(0, 0, 0);
    if (this.previous) this.step.subVectors(camera.position, this.previous).clampLength(0, 260 * dt);
    (this.previous ??= new THREE.Vector3()).copy(camera.position);

    this.pass.uniforms.uClear.value = aboard ? 0.8 : 0.45; // à bord, pas de vaisseau à dégager
    this._fog(dt, camera);
    if (piloting) this._shake(camera, ship);
    this.warning.classList.toggle("hidden", !piloting || this.level < 0.3);
    // Deux seuils : l'alarme ne bégaie pas quand la force oscille
    this._cabin(piloting && aboard, this.level, this.alarm ? 0.22 : 0.32);
  }

  /** Alarme et habitacle qui tremble, en vue cockpit. */
  _cabin(aboard, level, threshold) {
    this.alarm = aboard && level > threshold;
    document.body.classList.toggle("alarm", this.alarm);
    this.cabin ??= document.getElementById("cockpit");
    if (!this.cabin) return;
    const force = aboard && !this.calm && level > 0.02 ? level : 0;
    const c = this.clock;
    this.cabin.style.transform = force
      ? `translate(${(Math.sin(c * 33) + Math.sin(c * 57)) * 3 * force}px, ${(Math.sin(c * 41) + Math.sin(c * 23)) * 3 * force}px) scale(${1 + 0.03 * force})`
      : "";
  }

  _fog(dt, camera) {
    const on = this.density > 0.01 && !!this.nebula;
    this.pass.enabled = on;
    this.puffs.forEach((p) => { p.visible = on; });
    if (!on) return;
    const u = this.pass.uniforms;
    u.uDensity.value = this.density * 0.82;
    u.uColorA.value.set(this.nebula.color);
    u.uColorB.value.set(this.nebula.secondaryColor || this.nebula.color);
    camera.updateMatrixWorld();
    u.uRot.value.setFromMatrix4(camera.matrixWorld);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    u.uTan.value.set(tan * camera.aspect, tan);
    u.uFlow.value.addScaledVector(this.step, 0.006);
    u.uFlow.value.x += dt * 0.05;

    this.flash *= Math.exp(-dt * 6);
    this.nextFlash -= dt;
    if (this.nextFlash < 0 && this.density > 0.35 && !this.calm) {
      this.flash = 0.5 + Math.random() * 0.5;
      this.nextFlash = 1.5 + Math.random() * 4;
      u.uFlashDir.value.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8, -1).normalize().applyMatrix3(u.uRot.value);
    }
    u.uFlash.value = this.flash;

    const half = BOX / 2;
    this.puffs.forEach((p) => {
      const o = p.userData.offset.sub(this.step);
      for (const axis of ["x", "y", "z"]) {
        if (o[axis] > half) o[axis] -= BOX;
        else if (o[axis] < -half) o[axis] += BOX;
      }
      p.position.copy(camera.position).add(o);
      // Fondu au bord du cube et tout contre l'objectif
      const d = o.length();
      p.material.opacity = 0.26 * this.density * smoothstep(d, 25, 80) * (1 - smoothstep(d, half * 0.7, half));
      p.material.color.set(p.userData.second ? u.uColorB.value : u.uColorA.value).multiplyScalar(0.45);
    });
  }

  _shake(camera, ship) {
    if (this.level < 0.02 || this.calm) {
      ship.visualGroup.position.x = 0;
      return;
    }
    const c = this.clock;
    // Des rafales irrégulières plutôt qu'un tremblement continu
    const gust = 0.45 + 0.55 * clamp(Math.sin(c * 1.7) + Math.sin(c * 2.9 + 2), 0, 1);
    const force = this.level * gust * (0.6 + 0.4 * clamp(ship.speed / ship.baseMaxSpeed, 0, 1));
    const wave = (a, b) => (Math.sin(c * a) + Math.sin(c * b + 1.3)) / 2;
    camera.rotateX(wave(37, 61) * 0.011 * force);
    camera.rotateY(wave(29, 53) * 0.009 * force);
    camera.rotateZ(wave(13, 23) * 0.022 * force);
    ship.visualGroup.rotation.z += wave(11, 19) * 0.22 * force;
    ship.visualGroup.position.x = wave(17, 31) * 0.7 * force;
    ship.visualGroup.position.y += wave(23, 41) * 0.8 * force;
  }
}
