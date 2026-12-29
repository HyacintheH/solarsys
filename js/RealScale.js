// Plan du système solaire : la même échelle que le simulateur, vue de haut, pour voir à quel point l'espace est vide
import * as THREE from "three";
import { t, bodyName, LOCALE } from "./i18n.js";

const AU_KM = 149600000;
const AU_UNITS = 2000; // 1 UA dans cette vue
const KM_PER_UNIT = AU_KM / AU_UNITS;
// En cas de chevauchement, les noms les plus utiles restent affichés
const LABEL_ORDER = ["sun", "jupiter", "saturn", "neptune", "uranus", "earth", "pluto", "venus", "mars", "mercury"];

export function setupRealScale(ctx) {
  const world = document.getElementById("world");
  const { camera, controls, scene, planets } = ctx;
  const fmt = (n, digits = 0) => n.toLocaleString(LOCALE, { maximumFractionDigits: digits });

  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-real-scale";
  button.innerHTML = `📏 <span>${t("Plan à l'échelle", "Scale map")}</span>`;
  document.getElementById("explore-bar").appendChild(button);

  const ui = document.createElement("div");
  ui.id = "real-scale";
  ui.className = "game-ui hidden";
  ui.innerHTML = `<div class="rs-labels"></div>
    <div class="rs-panel"><p aria-live="polite"></p><div class="rs-chips"></div>
    <button type="button" class="card-action" data-quit>${t("Quitter", "Quit")}</button></div>`;
  world.appendChild(ui);
  const text = ui.querySelector("p");
  const labelLayer = ui.querySelector(".rs-labels");
  const chips = ui.querySelector(".rs-chips");

  let active = false;
  let focus = null; // null = vue d'ensemble
  let saved = null;
  let flight = null;
  const labels = [];
  const lastTarget = new THREE.Vector3();

  const au = (p) => p.semiMajorAxisKm / AU_KM;
  const radiusUnits = (p) => Number(p.data.radius_km) / KM_PER_UNIT;

  const addChip = (name, planet) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.textContent = name;
    chip.addEventListener("click", () => goTo(planet));
    chips.appendChild(chip);
    return { chip, planet };
  };
  const chipList = [addChip(t("Vue d'ensemble", "Overview"), null)];

  const addLabel = (object, name, parent, rank) => {
    const el = document.createElement("span");
    el.textContent = name;
    labelLayer.appendChild(el);
    labels.push({ el, object, parent, rank });
  };
  planets.forEach((p) => {
    chipList.push(addChip(bodyName(p.data.name), p));
    addLabel(p.mesh, bodyName(p.data.name), null, LABEL_ORDER.indexOf(p.data.name));
    p.satellites.forEach((s) => addLabel(s.mesh, bodyName(s.data.name), p, 99));
  });
  labels.sort((a, b) => a.rank - b.rank);

  const describe = (p) => {
    if (!p) return t(
      "Tailles et distances à la même échelle. Les planètes sont si petites qu'on ne les voit pas : choisis-en une.",
      "Sizes and distances at the same scale. Planets are too small to see: pick one."
    );
    const name = bodyName(p.data.name);
    const diameter = Number(p.data.radius_km) * 2;
    if (!p.semiMajorAxisKm) return t(
      `${name} : ${fmt(diameter)} km de diamètre, soit 109 Terres côte à côte.`,
      `${name}: ${fmt(diameter)} km across, or 109 Earths side by side.`
    );
    const minutes = p.semiMajorAxisKm / 299792 / 60;
    const light = minutes < 90 ? `${fmt(minutes, 1)} min` : `${fmt(minutes / 60, 1)} h`;
    const millions = fmt(p.semiMajorAxisKm / 1e6);
    let line = t(
      `${name} : à ${millions} millions de km du Soleil. La lumière met ${light} pour y arriver.`,
      `${name}: ${millions} million km from the Sun. Light takes ${light} to get there.`
    );
    if (p.data.name === "earth") line += t(" La Lune est à 30 Terres d'ici.", " The Moon is 30 Earths away.");
    return line;
  };

  const overviewDistance = () => (au(planets.find((p) => p.data.name === "neptune")) * AU_UNITS * 1.15) /
    Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect);

  // Où se placer pour regarder la destination (planète éclairée par le Soleil)
  const viewOf = (p) => {
    if (!p) return { target: new THREE.Vector3(), dir: new THREE.Vector3(0, 0.94, 0.34), distance: overviewDistance() };
    const target = p.mesh.position.clone();
    const dir = target.lengthSq() ? target.clone().negate().normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7) : new THREE.Vector3(0, 0, 1);
    dir.y += 0.25;
    return { target, dir: dir.normalize(), distance: (radiusUnits(p) * (p.data.name === "saturn" ? 11 : 6)) / Math.min(1, camera.aspect * 1.2) };
  };

  function goTo(planet) {
    focus = planet;
    chipList.forEach((c) => c.chip.classList.toggle("active", c.planet === planet));
    text.textContent = describe(planet);
    const offset = camera.position.clone().sub(controls.target);
    flight = { t: 0, target: controls.target.clone(), distance: offset.length(), dir: offset.normalize() };
    controls.enabled = false;
  }

  const setScale = (on) => {
    planets.forEach((p) => {
      if (p.sunActivity) {
        p.dot.scale.setScalar(on ? (0.045 * p.visualRadius) / radiusUnits(p) : 0.045);
        p.dot.material.opacity = 1;
      }
      if (p.sunActivity) p.sunActivity.group.visible = !on; // ses grains ne suivent pas le changement d'échelle
      const km = Number(p.data.radius_km);
      p.mesh.scale.setScalar(on ? radiusUnits(p) / p.visualRadius : 1);
      if (p.semiMajorAxisKm) {
        if (on) p.savedDistance = p.orbitDistance;
        p.setOrbitDistance(on ? au(p) * AU_UNITS : p.savedDistance);
      }
      p.satellites.forEach((s) => {
        if (on) s.savedX = s.mesh.position.x;
        const radius = Number(s.data.radius_km || 200);
        // Positions et tailles locales : la planète parente est déjà mise à l'échelle
        s.mesh.position.x = on ? (s.data.distance_from_parent_km / km) * p.visualRadius : s.savedX;
        s.mesh.scale.setScalar(on ? ((radius / km) * p.visualRadius) / s.mesh.geometry.parameters.radius : 1);
      });
    });
  };

  const enter = () => {
    if (active || ctx.ship.isWarping || document.body.classList.contains("scripted")) return;
    active = true;
    saved = {
      position: camera.position.clone(), quaternion: camera.quaternion.clone(), near: camera.near, fov: camera.fov,
      target: controls.target.clone(), enabled: controls.enabled, max: controls.maxDistance, min: controls.minDistance,
      bloom: ctx.bloomPass.strength,
      visible: scene.children.map((o) => [o, o.visible]),
      orbits: planets.map((p) => p.orbitLine.visible),
    };
    const keep = new Set(planets.flatMap((p) => [p.mesh, p.orbitLine]));
    scene.children.forEach((o) => {
      const sky = o.name === "ciel";
      if (!keep.has(o) && !o.isLight && !sky) o.visible = false;
    });
    planets.forEach((p) => {
      p.orbitLine.visible = p.semiMajorAxisKm > 0;
      p.orbitLine.material.opacity = 0.28;
    });
    setScale(true);
    document.body.classList.add("scripted", "real-scale");
    ui.classList.remove("hidden");
    window.dispatchEvent(new Event("resize")); // le menu disparaît, la vue prend toute la largeur
    ctx.audio.updateFlight({ speed: 0, throttle: 0, presence: 0.3 });
    camera.fov = 48;
    camera.updateProjectionMatrix();
    ctx.bloomPass.strength = 0.42;
    controls.maxDistance = 600000;
    controls.minDistance = 0;
    controls.target.set(0, 0, 0);
    camera.position.copy(viewOf(null).dir).multiplyScalar(overviewDistance());
    goTo(null);
  };

  const quit = () => {
    if (!active) return;
    active = false;
    flight = null;
    setScale(false);
    saved.visible.forEach(([o, v]) => (o.visible = v));
    planets.forEach((p, i) => (p.orbitLine.visible = saved.orbits[i]));
    camera.position.copy(saved.position);
    camera.quaternion.copy(saved.quaternion);
    camera.near = saved.near;
    camera.fov = saved.fov;
    camera.updateProjectionMatrix();
    controls.target.copy(saved.target);
    controls.enabled = saved.enabled;
    controls.maxDistance = saved.max;
    controls.minDistance = saved.min;
    ctx.bloomPass.strength = saved.bloom;
    document.body.classList.remove("scripted", "real-scale");
    ui.classList.add("hidden");
    window.dispatchEvent(new Event("resize"));
  };

  const point = new THREE.Vector3();
  const drawLabels = () => {
    const width = world.clientWidth;
    const height = world.clientHeight;
    const placed = [];
    camera.updateMatrixWorld();
    labels.forEach((label) => {
      const { el, object, parent } = label;
      object.getWorldPosition(point).project(camera);
      const x = (point.x * 0.5 + 0.5) * width;
      const y = (-point.y * 0.5 + 0.5) * height;
      const show = (!parent || parent === focus) && point.z < 1 && x > 0 && x < width && y > 0 && y < height &&
        !placed.some(([px, py]) => Math.abs(px - x) < 58 && Math.abs(py - y) < 20);
      el.style.display = show ? "block" : "none";
      if (!show) return;
      placed.push([x, y]);
      el.style.transform = `translate(${x}px, ${y}px)`;
    });
  };

  const update = (dt) => {
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / 2.2);
      const k = flight.t * flight.t * (3 - 2 * flight.t);
      const view = viewOf(focus);
      // La cible rejoint d'abord la planète, puis on plonge : elle ne sort pas du cadre
      controls.target.lerpVectors(flight.target, view.target, view.distance < flight.distance ? 1 - Math.pow(1 - k, 5) : Math.pow(k, 5));
      const distance = flight.distance * Math.pow(view.distance / flight.distance, k);
      camera.position.copy(flight.dir).lerp(view.dir, k).normalize().multiplyScalar(distance).add(controls.target);
      camera.lookAt(controls.target);
      if (flight.t === 1) {
        flight = null;
        controls.enabled = true;
        controls.minDistance = focus ? radiusUnits(focus) * 1.6 : 20;
        lastTarget.copy(controls.target);
      }
    } else {
      if (focus) {
        camera.position.add(point.copy(focus.mesh.position).sub(lastTarget));
        controls.target.copy(focus.mesh.position);
        lastTarget.copy(focus.mesh.position);
      }
      controls.update();
    }
    camera.near = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.02, 0.001, 10);
    camera.updateProjectionMatrix();
    planets.forEach((p) => {
      p.requestDetail(camera.position);
      if (p.sunActivity) p.dot.visible = focus !== p; // de loin, le Soleil reste un point brillant
    });
    drawLabels();
  };

  button.addEventListener("click", enter);
  ui.querySelector("[data-quit]").addEventListener("click", quit);
  window.addEventListener("keydown", (e) => e.code === "Escape" && quit());

  return {
    get active() { return active; },
    update,
  };
}
