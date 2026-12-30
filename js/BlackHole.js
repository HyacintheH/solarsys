/**
 * Tomber dans un trou noir (M87*, TON 618) : trop près, l'image se tord, le vaisseau s'étire, l'horloge du bord
 * (vue de la Terre) ralentit, puis on est recraché près de la Terre. De la science-fiction.
 */
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { t, LOCALE } from "./i18n.js";
import { sfx } from "./Sfx.js";

const FALL = 8; // secondes de chute
const OUT = 2.2; // secondes de retour

// Lentille : l'image est aspirée et tourbillonne autour du trou noir
const LensShader = {
  uniforms: { tDiffuse: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAmount: { value: 0 }, uAspect: { value: 1 }, uDark: { value: 0 }, uFlash: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uAmount, uAspect, uDark, uFlash; varying vec2 vUv;
    vec2 warp(float strength) {
      vec2 d = (vUv - uCenter) * vec2(uAspect, 1.0);
      float r = length(d);
      float pull = strength / (r * 5.0 + 0.35);
      float a = pull * 1.6;
      d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d * (1.0 + pull * 0.45);
      return uCenter + d / vec2(uAspect, 1.0);
    }
    void main() {
      vec3 c = vec3(texture2D(tDiffuse, warp(uAmount * 0.94)).r, texture2D(tDiffuse, warp(uAmount)).g, texture2D(tDiffuse, warp(uAmount * 1.07)).b);
      float r = length((vUv - uCenter) * vec2(uAspect, 1.0));
      float hole = uDark * 1.5;
      c *= mix(1.0, smoothstep(hole * 0.55, hole + 0.05, r), step(0.001, uDark));
      gl_FragColor = vec4(mix(c, vec3(1.0), uFlash), 1.0);
    }`,
};

export function setupBlackHole(ctx) {
  const holes = ctx.pois.filter((p) => p.data.category === "blackhole");
  if (!holes.length) return null;
  const shortName = (p) => p.data.id === "ton-618" ? "TON 618" : "M87*";
  let poi = holes[0]; // le plus proche du vaisseau
  const nearest = () => {
    poi = holes.reduce((a, b) => ship.group.position.distanceTo(b.mesh.position) < ship.group.position.distanceTo(a.mesh.position) ? b : a);
  };
  const world = document.getElementById("world");
  const ship = ctx.ship;
  const sound = sfx(ctx.audio);

  const lens = new ShaderPass(LensShader);
  lens.enabled = false;
  ctx.composer.insertPass(lens, ctx.composer.passes.length - 1);

  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-dive";
  button.className = "context-action hidden";
  const hud = document.createElement("div");
  hud.id = "fall-hud";
  hud.className = "game-ui hidden";
  hud.setAttribute("aria-live", "polite");
  world.append(button, hud);

  const center = new THREE.Vector3();
  const start = new THREE.Vector3();
  const toward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const look = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const screen = new THREE.Vector3();
  let active = false;
  let ejected = false;
  let clock = 0;
  let onboard = 0;
  let earthYears = 0;

  const fall = () => {
    if (active || ship.isWarping) return;
    nearest();
    center.copy(poi.mesh.position);
    active = true;
    ejected = false;
    clock = onboard = earthYears = 0;
    start.copy(ship.group.position);
    previous.copy(start);
    toward.subVectors(center, start).normalize();
    side.crossVectors(toward, THREE.Object3D.DEFAULT_UP).normalize();
    ship.lookAt(center);
    ship.velocity.set(0, 0, 0);
    ship.keys.clear();
    button.classList.add("hidden");
    hud.classList.remove("hidden");
    document.body.classList.add("scripted");
    lens.enabled = true;
    sound.tone(220, 28, FALL, 0.3, "sawtooth");
    sound.noise(1800, 60, FALL, 0.25);
  };
  button.addEventListener("click", fall);

  const spit = () => {
    ejected = true;
    const earth = ctx.planets.find((p) => p.data.name === "earth");
    faceEarth(earth);
    ship.visualGroup.scale.setScalar(1);
    if (ship.warpShield) ship.warpShield.visible = true;
    ship.visualGroup.rotation.z = 0;
    ship.snapCamera = true;
    ship.updateTransform();
    ctx.arrive(earth);
    sound.noise(120, 5000, 0.9, 0.4);
    sound.tone(60, 700, 0.7, 0.2);
  };

  // La Terre avance : on reste devant elle, le nez un peu dessous pour la voir au-dessus du vaisseau
  const faceEarth = (earth) => {
    ship.group.position.copy(ctx.approach(earth.mesh.position, earth.visualRadius * 5));
    look.copy(earth.mesh.position);
    look.y -= earth.visualRadius * 1.2;
    ship.lookAt(look);
    ship.updateTransform();
  };

  const stop = () => {
    active = false;
    lens.enabled = false;
    hud.classList.add("hidden");
    document.body.classList.remove("scripted");
    ctx.camera.fov = 48;
    ctx.camera.updateProjectionMatrix();
    ship.speed = 0;
    ship.isBoosting = false;
  };

  return {
    get active() { return active; },

    watch() {
      if (ship.isWarping || !ctx.piloting()) return button.classList.add("hidden");
      nearest();
      const distance = ship.group.position.distanceTo(poi.mesh.position);
      const label = t(`🕳️ Plonger dans ${shortName(poi)}`, `🕳️ Dive into ${shortName(poi)}`);
      if (button.textContent !== label) button.textContent = label;
      button.classList.toggle("hidden", distance > poi.data.visualRadius * 4);
      if (distance < poi.data.visualRadius * 1.3) fall();
    },

    update(dt) {
      clock += dt;
      ship.clock += dt;
      const camera = ctx.camera;
      const k = Math.min(1, clock / FALL);
      lens.uniforms.uAspect.value = camera.aspect;

      if (!ejected) {
        const e = k * k;
        const radius = start.distanceTo(center);
        ship.group.position.copy(start).addScaledVector(toward, radius * 0.93 * e);
        ship.lookAt(center);
        ship.visualGroup.rotation.z = e * k * 9;
        ship.visualGroup.scale.set(1 - 0.8 * e, 1 - 0.8 * e, 1 + 5 * e * k); // spaghettification
        ship.speed = 400 + e * 9000;
        ship.isBoosting = true;
        ship.updateTransform();
        ship._animateThrusters(1.2 + e, true);
        if (ship.warpShield) ship.warpShield.visible = false; // il s'étirerait avec la coque

        // La caméra passe de côté pour voir le vaisseau s'étirer
        const swing = THREE.MathUtils.smoothstep(k, 0, 0.35);
        goal.copy(ship.group.position)
          .addScaledVector(toward, -36)
          .addScaledVector(side, THREE.MathUtils.clamp(camera.aspect * 14, 8, 22) * swing); // moins de côté en écran étroit
        goal.y += 10.5;
        // La caméra accompagne la chute d'un bloc, sinon le vaisseau la distance
        camera.position.add(ship.group.position).sub(previous);
        previous.copy(ship.group.position);
        camera.position.lerp(goal, 1 - Math.exp(-dt * 5));
        look.copy(ship.group.position).addScaledVector(toward, 34);
        camera.lookAt(look);
        camera.fov = 48 + 30 * e;
        camera.updateProjectionMatrix();

        screen.copy(center).project(camera);
        lens.uniforms.uCenter.value.set((screen.x + 1) / 2, (screen.y + 1) / 2);
        lens.uniforms.uAmount.value = 1.5 * e;
        lens.uniforms.uDark.value = THREE.MathUtils.smoothstep(k, 0.72, 1);
        lens.uniforms.uFlash.value = 0;

        // Vu de loin : l'horloge du bord se fige pendant que celle de la Terre s'emballe
        const rate = Math.max(0.01, 1 - Math.pow(k, 0.7));
        onboard += dt * rate;
        earthYears += dt * Math.pow(k, 4) * 900;
        hud.innerHTML = `<div><span>${t("Horloge du bord, vue de la Terre", "Ship clock, seen from Earth")}</span><strong>${onboard.toFixed(2)} s</strong></div>
          <div><span>${t("Temps écoulé sur Terre", "Time gone by on Earth")}</span><strong>${clock < 2 ? `${clock.toFixed(2)} s` : `${Math.round(earthYears).toLocaleString(LOCALE)} ${t("ans", "years")}`}</strong></div>`;
        if (k >= 1) spit();
      } else {
        const out = Math.min(1, (clock - FALL) / OUT);
        faceEarth(ctx.planets.find((p) => p.data.name === "earth"));
        ship.speed = 0;
        ship.isBoosting = false;
        ship._animateThrusters(0.3, false);
        ship.snapCamera = true;
        ship.updateChaseCamera(camera, dt);
        lens.uniforms.uCenter.value.set(0.5, 0.5);
        lens.uniforms.uAmount.value = 0.8 * Math.pow(1 - out, 3);
        lens.uniforms.uDark.value = 0;
        lens.uniforms.uFlash.value = Math.pow(1 - out, 2);
        hud.innerHTML = `<div class="fall-end"><strong>${t("Recraché près de la Terre !", "Spat out near Earth!")}</strong><span>${t("Science-fiction : d'un vrai trou noir, rien ne ressort.", "Science fiction: nothing gets out of a real black hole.")}</span></div>`;
        if (clock > FALL + OUT + 2.5) stop();
      }
    },
  };
}
