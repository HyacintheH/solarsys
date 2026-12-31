/**
 * À bord pendant un voyage commenté : hublot et pupitre, poussières qui filent en route,
 * léger tremblement et bourdonnement du vaisseau.
 */
import * as THREE from "three";
import { t, LANG } from "./i18n.js";

const HUBLOT = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="vc-metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a4558"/><stop offset=".18" stop-color="#1b2435"/><stop offset="1" stop-color="#070b13"/>
    </linearGradient>
    <radialGradient id="vc-glass" cx=".5" cy=".42" r=".72">
      <stop offset=".68" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#vc-glass)"/>
  <path d="M0 0H1600V54C1300 22 1100 16 800 16S300 22 0 54Z" fill="url(#vc-metal)"/>
  <path d="M0 0H92C60 250 40 520 46 900H0Z" fill="url(#vc-metal)"/>
  <path d="M1600 0H1508C1540 250 1560 520 1554 900H1600Z" fill="url(#vc-metal)"/>
  <path d="M0 790C180 770 300 800 420 842H1180C1300 800 1420 770 1600 790V900H0Z" fill="url(#vc-metal)"/>
  <g fill="none" stroke="#6b4a39" stroke-width="7">
    <path d="M0 790C180 770 300 800 420 842H1180C1300 800 1420 770 1600 790"/>
  </g>
  <g fill="none" stroke="#00d2ff" stroke-width="1.5" opacity=".4">
    <path d="M92 0C60 250 40 520 46 782M1508 0C1540 250 1560 520 1554 782M0 54C300 22 500 16 800 16S1300 22 1600 54"/>
  </g>
  <g fill="#f5b041"><circle cx="760" cy="8" r="3"/><circle cx="800" cy="8" r="3" fill="#00d2ff"/><circle cx="840" cy="8" r="3"/></g>
</svg>`;

export function setupCroisiere(root, scene) {
  const frame = document.createElement("div");
  frame.className = "voyage-cockpit";
  frame.innerHTML = `${HUBLOT}<dl class="vc-read vc-left"><dt>${t("Cap", "Heading")}</dt><dd data-cap></dd></dl>
    <dl class="vc-read vc-right"><dt>${t("Distance", "Distance")}</dt><dd data-dist></dd><dt>${t("Allure", "Speed")}</dt><dd data-speed></dd></dl>`;
  root.prepend(frame);
  const cap = frame.querySelector("[data-cap]");
  const dist = frame.querySelector("[data-dist]");
  const speed = frame.querySelector("[data-speed]");

  // Poussières qui filent : la seule chose qui dise vraiment qu'on avance
  const count = 420;
  const home = new Float32Array(count * 6);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.sqrt(Math.random()) * 45;
    const p = [Math.cos(a) * r, Math.sin(a) * r * 0.65, Math.random() * 160];
    home.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(home, 3));
  geometry.setAttribute("tail", new THREE.BufferAttribute(end, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uRun: { value: 0 }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float tail;
      uniform float uRun, uPower;
      varying float vA;
      void main() {
        float z = mod(position.z + uRun, 160.0) - 158.0;
        vec3 p = vec3(position.xy, z - tail * (0.4 + uPower * 9.0));
        vA = (1.0 - tail) * uPower * smoothstep(-158.0, -110.0, z) * smoothstep(0.0, -8.0, z);
        gl_Position = projectionMatrix * vec4(p, 1.0); // repère de la caméra
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        gl_FragColor = vec4(0.72, 0.84, 1.0, vA * 0.55);
        #include <colorspace_fragment>
      }`,
  });
  const streaks = new THREE.LineSegments(geometry, material);
  streaks.frustumCulled = false;
  streaks.name = "filantes";
  streaks.visible = false;

  let clock = 0;
  let thrust = 0;
  let last = "";
  let wait = 0;
  const quake = new THREE.Quaternion();
  const euler = new THREE.Euler();
  let audio = null;

  // Bourdonnement du réacteur : deux notes graves et un souffle filtré
  function startHum() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 160;
    low.connect(gain);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0, v = 0; i < data.length; i++) data[i] = v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const boost = ctx.createGain();
    boost.gain.value = 7;
    source.connect(boost).connect(low);
    source.start();
    const oscs = [46, 69.3].map((f) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      osc.connect(g).connect(low);
      osc.start();
      return osc;
    });
    audio = { ctx, gain, low, oscs };
  }

  return {
    start(audible) {
      scene.add(streaks);
      if (audible) startHum();
      audio?.ctx.resume();
    },
    stop() {
      scene.remove(streaks);
      audio?.ctx.close();
      audio = null;
      thrust = 0;
    },
    /** moving : allure de 0 (à l'arrêt) à 1 (pleine route). */
    update(dt, camera, { moving, name, distance, audible, paused }) {
      clock += dt;
      thrust += (moving - thrust) * Math.min(1, dt * 1.6);
      material.uniforms.uRun.value += dt * (4 + thrust * 190);
      material.uniforms.uPower.value = thrust;
      streaks.visible = thrust > 0.03;
      // Toujours vivant, même à l'arrêt : une respiration lente, un frémissement en route
      const shake = thrust * 0.0022;
      euler.set(
        Math.sin(clock * 0.37) * 0.0022 + Math.sin(clock * 31) * shake * Math.sin(clock * 7.3),
        Math.sin(clock * 0.23) * 0.0028 + Math.sin(clock * 23) * shake * 0.5,
        Math.sin(clock * 0.19) * 0.003,
      );
      camera.quaternion.multiply(quake.setFromEuler(euler));
      if (audio) {
        const now = audio.ctx.currentTime;
        audio.gain.gain.setTargetAtTime(paused || !audible ? 0 : 0.035 + thrust * 0.09, now, 0.3);
        audio.low.frequency.setTargetAtTime(140 + thrust * 420, now, 0.3);
        audio.oscs.forEach((o, i) => o.frequency.setTargetAtTime([46, 69.3][i] * (1 + thrust * 0.5), now, 0.5));
      }
      // La page n'est écrite que quelques fois par seconde
      if ((wait -= dt || 0.016) > 0) return;
      wait = 0.3;
      const km = distance * 20;
      const text = km > 3e7 ? `${(km / 149.6e6).toFixed(km > 15e8 ? 1 : 2)} ${t("UA", "AU")}`
        : `${Math.round(km).toLocaleString(LANG === "en" ? "en-GB" : "fr-FR")} km`;
      const pace = thrust > 0.6 ? t("Croisière", "Cruise") : thrust > 0.08 ? t("Approche", "Approach") : t("En observation", "Holding");
      const all = `${name}|${text}|${pace}`;
      if (all !== last) { last = all; cap.textContent = name; dist.textContent = text; speed.textContent = pace; }
    },
  };
}
