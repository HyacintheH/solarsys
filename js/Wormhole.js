/**
 * Le trou de ver : un tourbillon au-dessus du système solaire. On choisit sa destination,
 * on traverse le tunnel, et on arrive sur une carte 3D (voir GalaxyView.js). De la science-fiction.
 */
import * as THREE from "three";
import { createGalaxyView } from "./GalaxyView.js";
import { t } from "./i18n.js";
import { UA } from "./Echelle.js";
import { loadGen } from "./TextureLibrary.js";
import { sfx } from "./Sfx.js";
import { stamp } from "./Carnet.js";

const POSITION = [-6.5, 5, -5.5].map((n) => n * UA); // au-dessus du plan des planètes
const RADIUS = 420;
const CROSSING = 3.2; // secondes de tunnel

const vertex = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
// Anneaux qui s'enroulent vers le centre ; uTunnel = 1 : plein écran, opaque
const fragment = `
  varying vec2 vUv; uniform float uTime, uTunnel, uAspect, uFlash;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0 * vec2(mix(1.0, uAspect, uTunnel), 1.0);
    float r = length(p) + 0.001, a = atan(p.y, p.x);
    float depth = 0.35 / r + uTime * (0.25 + uTunnel);
    float arms = sin(a * 3.0 + depth * 7.0) * 0.5 + 0.5;
    float rings = sin(depth * 19.0 + sin(a * 5.0) * 1.5) * 0.5 + 0.5;
    float glow = pow(arms, 3.0) * 0.8 + pow(rings, 8.0) * 0.5;
    vec3 color = mix(vec3(0.05, 0.12, 0.45), vec3(0.55, 0.35, 1.0), arms) * (0.35 + glow) + vec3(0.6, 0.85, 1.0) * glow * 0.45;
    color += vec3(1.0, 0.95, 0.85) * exp(-r * mix(9.0, 5.0, uTunnel)) * 1.4;
    float alpha = mix(smoothstep(1.0, 0.55, r), 1.0, uTunnel);
    gl_FragColor = vec4(mix(color, vec3(1.0), uFlash), alpha);
  }`;

const material = (extra = {}) => new THREE.ShaderMaterial({
  vertexShader: vertex,
  fragmentShader: fragment,
  uniforms: { uTime: { value: 0 }, uTunnel: { value: 0 }, uAspect: { value: 1 }, uFlash: { value: 0 } },
  transparent: true,
  depthWrite: false,
  ...extra,
});

export function setupWormhole(ctx) {
  const ship = ctx.ship;
  const sound = sfx(ctx.audio);
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2), material());
  mouth.position.set(...POSITION);
  mouth.onBeforeRender = (renderer, scene, camera) => {
    mouth.material.uniforms.uTime.value = performance.now() / 1000;
    mouth.quaternion.copy(camera.quaternion);
    mouth.updateMatrixWorld();
  };
  ctx.scene.add(mouth);

  // L'image du vortex, qui tourne sur elle-même ; le tourbillon calculé reste en repli
  let painting = false;
  const paint = () => loadGen("gx/vortex").then((tex) => {
    if (!tex) return;
    const painted = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const disc = new THREE.Mesh(mouth.geometry, painted);
    disc.onBeforeRender = () => {
      if (!calm) tex.rotation = performance.now() / 5000;
    };
    tex.center.set(0.5, 0.5);
    mouth.material.colorWrite = false; // il reste "rendu" pour continuer à faire face à la caméra
    disc.scale.setScalar(1.25);
    mouth.add(disc);
  });

  const world = document.getElementById("world");
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-wormhole";
  button.className = "context-action hidden";
  button.textContent = t("🌀 Entrer dans le trou de ver", "🌀 Enter the wormhole");
  const menu = document.createElement("div");
  menu.id = "wormhole-menu";
  menu.className = "game-ui hidden";
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", t("Choisir la destination", "Choose your destination"));
  menu.innerHTML = `<div>
    <h2>${t("Où mène ce trou de ver ?", "Where does this wormhole lead?")}</h2>
    <button type="button" data-to="starwars">${t("La galaxie de Star Wars", "The Star Wars galaxy")}</button>
    <button type="button" data-to="dune">${t("L'univers de Dune", "The Dune universe")}</button>
    <button type="button" data-to="">${t("Rester ici", "Stay here")}</button>
    <p>${t("Science-fiction : personne n'a encore observé de trou de ver.", "Science fiction: no wormhole has ever been observed.")}</p>
  </div>`;
  world.append(button, menu);

  // Plein écran pendant la traversée
  const tunnel = material({ depthTest: false });
  tunnel.uniforms.uTunnel.value = 1;
  const tunnelScene = new THREE.Scene();
  tunnelScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tunnel));
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();

  let data = null;
  let view = null;
  let state = null; // "crossing" | "there"
  let clock = 0;
  let destination = "";

  const refresh = () => window.dispatchEvent(new Event("resize"));
  const busy = () => document.body.classList.contains("scripted");

  function leave() {
    if (state === "there") stamp("wormhole"); // tampon au retour, une fois le voyage fait
    view?.close();
    state = null;
    document.body.classList.remove("scripted", "in-galaxy");
    ship.keys.clear();
    ship.snapCamera = true;
    refresh();
  }

  async function cross(to) {
    menu.classList.add("hidden");
    if (!to) return;
    try {
      data ||= await fetch("data/galaxies.json").then((r) => r.json());
    } catch (error) {
      console.error("Carte des galaxies indisponible:", error);
      return;
    }
    view ||= createGalaxyView(ctx, data, leave);
    destination = to;
    state = "crossing";
    clock = 0;
    ship.velocity.set(0, 0, 0);
    ship.keys.clear();
    document.body.classList.add("scripted", "in-galaxy");
    refresh();
    sound.noise(150, 3000, CROSSING, 0.25);
    sound.tone(60, 480, CROSSING, 0.18, "sine");
  }

  const ask = () => {
    if (busy() || ship.isWarping) return;
    button.classList.add("hidden");
    menu.classList.remove("hidden");
    menu.querySelector("button").focus();
  };
  button.addEventListener("click", ask);
  menu.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => cross(b.dataset.to)));
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.classList.add("hidden"); });

  // Entrée du menu latéral, rangée avec l'Univers
  const group = document.getElementById("menu-universe");
  if (group) {
    const title = document.createElement("div");
    title.className = "menu-section-title";
    title.textContent = t("Autres galaxies", "Other galaxies");
    const entry = document.createElement("button");
    entry.type = "button";
    entry.className = "poi-btn";
    entry.dataset.poi = "wormhole";
    entry.style.setProperty("--poi-color", "#9d7bff");
    entry.innerHTML = `<span class="poi-btn-name">${t("Trou de ver", "Wormhole")}</span>`;
    entry.dataset.stop = RADIUS * 3;
    entry.target = mouth; // pour fixer le cap au clic droit
    entry.addEventListener("click", () => {
      ctx.pilot();
      ctx.aim(t("Trou de ver", "Wormhole"), mouth, "#9d7bff", "wormhole");
      ship.warpTo(mouth.position, RADIUS * 3, () => ship.lookAt(mouth.position));
    });
    group.append(title, entry);
  }

  return {
    get active() { return state !== null; },

    // Mode debug : ?skip=1&galaxy=starwars|dune
    cross,

    watch() {
      const distance = ship.group.position.distanceTo(mouth.position);
      const near = distance < RADIUS * 4;
      // L'image part dès qu'on vise le trou de ver, ou qu'on s'en approche
      if (!painting && (distance < RADIUS * 200 || ctx.target()?.object3D === mouth)) {
        painting = true;
        paint();
      }
      button.classList.toggle("hidden", !near || ship.isWarping || !ctx.piloting() || !menu.classList.contains("hidden"));
      if (!near) menu.classList.add("hidden");
    },

    update(dt) {
      if (state === "there") return view.update(dt);
      clock += dt;
      ctx.renderer.getSize(size);
      tunnel.uniforms.uAspect.value = size.x / size.y;
      tunnel.uniforms.uTime.value = calm ? 0 : clock;
      tunnel.uniforms.uFlash.value = calm ? 0 : THREE.MathUtils.smoothstep(clock, CROSSING - 0.6, CROSSING);
      ctx.renderer.render(tunnelScene, flat);
      if (clock >= CROSSING) {
        state = "there";
        view.open(destination);
      }
    },
  };
}
