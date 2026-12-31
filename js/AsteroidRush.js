/**
 * La pluie d'astéroïdes : une minute dans la ceinture, on esquive les rochers
 * et on ramasse les cristaux. Le record reste dans le navigateur.
 */
import * as THREE from "three";
import { t, LOCALE } from "./i18n.js";
import { sfx } from "./Sfx.js";

const DURATION = 60;
const COUNTDOWN = 3;
const KEY = "solarsys-record-asteroides";
const FAR = 650; // distance d'apparition des rochers

const best = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };

function rockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const [a, b, c] = [Math.random() * 6, Math.random() * 6, Math.random() * 6];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + 0.25 * Math.sin(v.x * 3 + a) * Math.sin(v.y * 4 + b) + 0.18 * Math.sin(v.z * 5 + c));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function setupAsteroidRush(ctx) {
  const world = document.getElementById("world");
  const ship = ctx.ship;
  const sound = sfx(ctx.audio);

  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-rush";
  button.innerHTML = `☄️ <span>${t("Pluie d'astéroïdes", "Asteroid shower")}</span>`;
  document.getElementById("explore-bar").appendChild(button);
  const hud = document.createElement("div");
  hud.id = "rush-hud";
  hud.className = "game-ui hidden";
  hud.innerHTML = `<div class="rush-stats"><span data-s="time"></span><strong data-s="score"></strong><span data-s="shields"></span></div>
    <p data-s="message" aria-live="polite"></p><button type="button" class="card-action">${t("Quitter", "Quit")}</button>`;
  const modal = document.createElement("div");
  modal.id = "rush-modal";
  modal.className = "card-modal game-ui hidden";
  world.append(hud, modal);
  const $ = (s) => hud.querySelector(`[data-s="${s}"]`);

  // Tout le jeu vit dans un repère posé dans la ceinture, le long de l'orbite
  const arena = new THREE.Group();
  arena.visible = false;
  ctx.scene.add(arena);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x6f675c, roughness: 0.95 });
  // Demandée au lancement du jeu : le compte à rebours couvre le téléchargement
  const dressRocks = () => {
    if (dressRocks.asked) return;
    dressRocks.asked = true;
    new THREE.TextureLoader().load("img/asteroid.jpg", (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      rockMaterial.map = texture;
      rockMaterial.color.setHex(0xcfc4b5);
      rockMaterial.needsUpdate = true;
    });
  };
  const shapes = [rockGeometry(), rockGeometry(), rockGeometry(), rockGeometry()];
  const rocks = Array.from({ length: 80 }, (_, i) => new THREE.Mesh(shapes[i % shapes.length], rockMaterial));
  const gemMaterial = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa62b, emissiveIntensity: 1.4 });
  const gems = Array.from({ length: 6 }, () => new THREE.Mesh(new THREE.OctahedronGeometry(2.4), gemMaterial));
  arena.add(...rocks, ...gems);
  const streakCount = 160;
  const streaks = new Float32Array(streakCount * 6);
  const streakGeometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(streaks, 3));
  const lines = new THREE.LineSegments(streakGeometry, new THREE.LineBasicMaterial({ color: 0x9be7ff, transparent: true, opacity: 0.45 }));
  lines.frustumCulled = false;
  arena.add(lines);

  const anchor = new THREE.Vector3();
  const offset = new THREE.Vector2();
  const target = new THREE.Vector2();
  const local = new THREE.Vector3();
  const bounds = { x: 30, up: 18, down: -12 };
  let active = false;
  let playing = false;
  let clock = 0;
  let score = 0;
  let shields = 3;
  let invulnerable = 0;
  let nextRock = 0;
  let nextGem = 0;
  let distance = 90;
  let drag = null;

  const rand = (a, b) => a + Math.random() * (b - a);

  const begin = () => {
    if (active || ship.isWarping) return;
    dressRocks();
    ctx.pilot();
    active = playing = true;
    clock = -COUNTDOWN;
    score = 0;
    shields = 3;
    invulnerable = nextRock = 0;
    nextGem = 3;
    offset.set(0, 0);
    target.set(0, 0);
    const radius = ctx.beltRadius;
    const angle = Math.random() * Math.PI * 2;
    anchor.set(Math.cos(angle) * radius, radius * 0.03, Math.sin(angle) * radius);
    ship.group.position.copy(anchor);
    ship.yaw = -angle; // tangent à l'orbite
    ship.pitch = ship.roll = 0;
    ship.velocity.set(0, 0, 0);
    ship.keys.clear();
    ship.updateTransform();
    arena.position.copy(anchor);
    arena.quaternion.copy(ship.group.quaternion);
    arena.visible = true;
    [...rocks, ...gems].forEach((m) => (m.visible = false));
    for (let i = 0; i < streakCount; i++) {
      const [x, y, z] = [rand(-90, 90), rand(-60, 60), -rand(0, FAR)];
      streaks.set([x, y, z, x, y, z - 9], i * 6);
    }
    if (ship.engineTrail) ship.engineTrail.visible = false;
    modal.classList.add("hidden");
    hud.classList.remove("hidden");
    document.body.classList.add("scripted", "gaming");
    ctx.camera.fov = 48;
    ctx.camera.updateProjectionMatrix();
    $("message").textContent = "";
  };

  const quit = () => {
    active = playing = false;
    arena.visible = false;
    hud.classList.add("hidden");
    modal.classList.add("hidden");
    document.body.classList.remove("scripted", "gaming");
    if (ship.engineTrail) ship.engineTrail.visible = true;
    ship.visualGroup.visible = true;
    ship.keys.clear();
    ship.speed = 0;
    ship.snapCamera = true;
  };

  const end = () => {
    playing = false;
    const previous = best();
    const record = score > previous;
    if (record) try { localStorage.setItem(KEY, String(score)); } catch { /* sans stockage, pas de record */ }
    ship.visualGroup.visible = true;
    const text = t(`J'ai fait ${score} points dans la pluie d'astéroïdes de SolarSys. Tu fais mieux ?`, `I scored ${score} in the SolarSys asteroid shower. Can you beat it?`);
    modal.innerHTML = `<div class="card-box">
      <h2>${shields > 0 ? t("Ceinture traversée !", "You made it through!") : t("Vaisseau cabossé !", "Ship wrecked!")}</h2>
      <p class="rush-score">${score.toLocaleString(LOCALE)} ${t("points", "points")}</p>
      <p>${record ? t("Nouveau record !", "New record!") : `${t("Record", "Record")} : ${previous.toLocaleString(LOCALE)}`}</p>
      <div><button type="button" class="card-action" data-do="again">${t("Rejouer", "Play again")}</button>
      <button type="button" class="card-action hidden" data-do="share">${t("Défier un ami", "Challenge a friend")}</button>
      <button type="button" class="card-action" data-do="quit">${t("Fermer", "Close")}</button></div></div>`;
    modal.querySelector('[data-do="again"]').addEventListener("click", () => { active = false; begin(); });
    modal.querySelector('[data-do="quit"]').addEventListener("click", quit);
    if (navigator.share) {
      const share = modal.querySelector('[data-do="share"]');
      share.classList.remove("hidden");
      share.addEventListener("click", () => navigator.share({ text: `${text} https://solarsys.netlify.app/` }).catch(() => {}));
    }
    modal.classList.remove("hidden");
  };

  button.addEventListener("click", begin);
  hud.querySelector("button").addEventListener("click", quit);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && active) quit(); });

  // Glisser le doigt (ou la souris) déplace le vaisseau
  const canvas = ctx.renderer.domElement;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => { if (active) drag = { x: e.clientX, y: e.clientY }; });
  window.addEventListener("pointerup", () => (drag = null));
  window.addEventListener("pointercancel", () => (drag = null));
  window.addEventListener("pointermove", (e) => {
    if (!active || !drag) return;
    const scale = 90 / Math.min(canvas.clientWidth, canvas.clientHeight);
    target.x += (e.clientX - drag.x) * scale;
    target.y -= (e.clientY - drag.y) * scale;
    drag = { x: e.clientX, y: e.clientY };
  });

  const spawn = (mesh, x, y, scale) => {
    mesh.position.set(x, y, -FAR);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    mesh.userData = { spin: rand(-1.5, 1.5), counted: false };
    mesh.visible = true;
  };

  return {
    get active() { return active; },

    update(dt) {
      const camera = ctx.camera;
      if (playing) clock += dt;
      ship.clock += dt;
      const started = clock >= 0;
      const speed = 190 + Math.max(0, clock) * 3.2; // ça accélère

      // Le champ de jeu tient dans l'écran, en hauteur comme en largeur
      const tan = Math.tan(THREE.MathUtils.degToRad(24));
      distance = THREE.MathUtils.clamp(30 / (tan * camera.aspect), 72, 140);
      bounds.x = Math.min(32, distance * tan * camera.aspect * 0.85);

      const key = (...codes) => codes.some((c) => ship.keys.has(c));
      const moveX = (key("KeyD", "ArrowRight") ? 1 : 0) - (key("KeyA", "ArrowLeft") ? 1 : 0) - ship.axes.turn;
      const moveY = (key("KeyW", "ArrowUp", "KeyE") ? 1 : 0) - (key("KeyS", "ArrowDown", "KeyF") ? 1 : 0) + ship.axes.pitch;
      if (playing) {
        target.x = THREE.MathUtils.clamp(target.x + moveX * 48 * dt, -bounds.x, bounds.x);
        target.y = THREE.MathUtils.clamp(target.y + moveY * 40 * dt, bounds.down, bounds.up);
      }
      const before = offset.x;
      offset.lerp(target, 1 - Math.exp(-dt * 9));
      ship.group.position.copy(anchor).add(local.set(offset.x, offset.y, 0).applyQuaternion(arena.quaternion));
      ship.roll = THREE.MathUtils.clamp(-(offset.x - before) / Math.max(dt, 0.001) * 0.015, -0.6, 0.6);
      ship.speed = playing ? 1400 : 200;
      ship.updateTransform();
      ship._animateThrusters(playing ? 1.4 : 0.4, false);
      invulnerable = Math.max(0, invulnerable - dt);
      ship.visualGroup.visible = invulnerable === 0 || Math.floor(invulnerable * 10) % 2 === 0;

      camera.position.copy(anchor).add(local.set(offset.x * 0.35, offset.y * 0.35 + distance * 0.22, distance).applyQuaternion(arena.quaternion));
      local.set(offset.x * 0.35, offset.y * 0.35, -30).applyQuaternion(arena.quaternion).add(anchor);
      camera.lookAt(local);
      if (invulnerable > 1) camera.rotateZ(Math.sin(invulnerable * 60) * 0.02);

      for (let i = 0; i < streakCount; i++) {
        let z = streaks[i * 6 + 2] + speed * dt * 1.4;
        if (z > 40) z -= FAR;
        streaks[i * 6 + 2] = z;
        streaks[i * 6 + 5] = z - speed * 0.05;
      }
      streakGeometry.attributes.position.needsUpdate = true;
      if (!playing) return;

      if (started && (nextRock -= dt) <= 0) {
        nextRock = Math.max(0.12, 0.45 - clock * 0.0055);
        const rock = rocks.find((r) => !r.visible);
        // Un rocher sur quatre vise le vaisseau : rester immobile ne paie pas
        const aim = Math.random() < 0.25;
        if (rock) spawn(rock, aim ? offset.x + rand(-4, 4) : rand(-45, 45), aim ? offset.y + rand(-3, 3) : rand(-22, 28), rand(2, 5.5));
      }
      if (started && (nextGem -= dt) <= 0) {
        nextGem = rand(3, 5);
        const gem = gems.find((g) => !g.visible);
        if (gem) spawn(gem, rand(-bounds.x, bounds.x) * 0.9, rand(bounds.down, bounds.up), 1);
      }

      for (const mesh of [...rocks, ...gems]) {
        if (!mesh.visible) continue;
        const from = mesh.position.z;
        mesh.position.z += speed * dt;
        mesh.rotation.x += mesh.userData.spin * dt;
        mesh.rotation.y += mesh.userData.spin * dt * 0.7;
        if (mesh.position.z > 45) { mesh.visible = false; continue; }
        const isGem = mesh.material === gemMaterial;
        if (from < 4 && mesh.position.z >= -4) {
          const dx = mesh.position.x - offset.x;
          const dy = mesh.position.y - offset.y;
          // Le fuselage est plus large que haut
          const reach = isGem ? 8 : mesh.scale.x * 0.85;
          if ((dx / (reach + (isGem ? 2 : 6))) ** 2 + (dy / (reach + (isGem ? 1 : 2.5))) ** 2 < 1) {
            if (isGem) {
              mesh.visible = false;
              score += 50;
              sound.tone(880, 1760, 0.18, 0.18, "triangle");
            } else if (invulnerable === 0) {
              mesh.visible = false;
              shields -= 1;
              invulnerable = 1.6;
              sound.noise(900, 80, 0.6, 0.5);
              sound.tone(140, 45, 0.5, 0.3, "square");
              navigator.vibrate?.(180);
            }
          }
        }
        if (!isGem && mesh.visible && !mesh.userData.counted && mesh.position.z > 8) {
          mesh.userData.counted = true;
          score += 10;
        }
      }

      const left = Math.max(0, DURATION - Math.max(0, clock));
      $("time").textContent = `⏱ ${Math.ceil(left)} s`;
      $("score").textContent = score.toLocaleString(LOCALE);
      $("shields").textContent = "🛡️".repeat(Math.max(0, shields)) || "💥";
      $("message").textContent = !started
        ? `${Math.ceil(-clock)}`
        : clock < 3 ? t("Glisse le doigt ou utilise les flèches. Attrape les cristaux !", "Drag your finger or use the arrows. Grab the crystals!") : "";
      if (left === 0 || shields <= 0) end();
    },
  };
}
