/**
 * Cartes 3D atteintes par le trou de ver : la galaxie de Star Wars (grille galactique)
 * et l'univers de Dune (vraies étoiles de la Voie lactée). Décors originaux, dessinés ici.
 */
import { touche } from "./Clavier.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { t, LANG, LOCALE } from "./i18n.js";
import { loadGen } from "./TextureLibrary.js";
import { galaxyMap } from "./GalaxyMap.js";
import { Hyperspace } from "./Hyperspace.js";

const SQUARE_LY = 5000; // une case de la grille, environ

// Générateur à graine : la galaxie est la même à chaque visite
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = Math.imul(s ^ (s >>> 15), 1 | s);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (text) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

function sprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.3, "rgba(255,255,255,0.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const PALETTES = {
  desert: ["#8a5a2b", "#c99a55", "#ecd39a"], rust: ["#3d1810", "#8d3f24", "#c9773f"],
  ice: ["#7fa6c4", "#cfe4f2", "#ffffff"], ocean: ["#06244a", "#0f5c96", "#7fc7d9"],
  terran: ["#0d3d73", "#2f7a46", "#d9e6ea"], forest: ["#0c2b18", "#1f5a2e", "#7a9a5a"],
  jungle: ["#2a1450", "#2e7d4f", "#d77fa8"], grass: ["#4f6b2a", "#a7a34e", "#4f86a8"],
  swamp: ["#16241a", "#43532f", "#8a8a5c"], lava: ["#0c0605", "#4a140a", "#ff7a1a"],
  city: ["#1b1f2a", "#4a4f5e", "#ffcf7a"], night: ["#05060c", "#1c2038", "#5a6a9a"],
  rock: ["#2f2b28", "#6f655a", "#b3a695"], gas: ["#8a4f4a", "#d99a7a", "#f6dcc0"],
};

// Texture de planète : bruit sur une sphère (sans couture), ou bandes pour les géantes gazeuses
function planetTexture(kind, seed) {
  const W = 256, H = 128;
  const rnd = random(seed);
  const waves = [...Array(22)].map((_, i) => {
    const f = 1.6 * Math.pow(1.17, i);
    const a = rnd() * 6.283, z = rnd() * 2 - 1, r = Math.sqrt(1 - z * z);
    return [Math.cos(a) * r * f, Math.sin(a) * r * f, z * f, rnd() * 6.283, 1 / Math.pow(f, 0.7)];
  });
  const total = waves.reduce((s, w) => s + w[4], 0);
  const colors = PALETTES[kind].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(W, H);
  for (let j = 0; j < H; j++) {
    const lat = (j / H - 0.5) * Math.PI;
    for (let i = 0; i < W; i++) {
      const lon = (i / W) * Math.PI * 2;
      const x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon);
      let n = 0;
      for (const w of waves) n += Math.sin(w[0] * x + w[1] * y + w[2] * z + w[3]) * w[4];
      n = n / total * 2.4;
      let v = THREE.MathUtils.clamp(0.5 + n, 0, 1);
      if (kind === "gas") v = 0.5 + 0.5 * Math.sin(y * 16 + n * 3);
      let c = v < 0.5 ? colors[0].map((a, k) => a + (colors[1][k] - a) * v * 2) : colors[1].map((a, k) => a + (colors[2][k] - a) * (v - 0.5) * 2);
      // Coulées de lave et lumières des villes le long des lignes de niveau
      if (kind === "lava" || kind === "city") c = Math.abs(n) < 0.05 ? colors[2] : colors[n > 0 ? 1 : 0];
      image.data.set([c[0], c[1], c[2], 255], (j * W + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Position d'une case « R-16 » : lettres d'ouest en est, numéros du nord au sud
function gridPosition(grid) {
  const [letter, row] = grid.split("-");
  return new THREE.Vector3(letter.charCodeAt(0) - "L".charCodeAt(0), 0, Number(row) - 10);
}

// Direction réelle dans le ciel ; les distances sont resserrées pour que tout reste visible
function skyPosition({ ra, dec, ly }) {
  const a = THREE.MathUtils.degToRad(ra), d = THREE.MathUtils.degToRad(dec);
  return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)).multiplyScalar(Math.sqrt(ly) * 0.55);
}

function galaxyPoints(count, texture, size, seed, place) {
  const rnd = random(seed);
  const positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const p = place(rnd, color);
    positions.set(p, i * 3);
    colors.set([color.r, color.g, color.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ map: texture, size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
}

// Disque spiral de 10 cases de rayon autour du centre (K-10, près de Coruscant)
function spiral(count, texture) {
  return galaxyPoints(count, texture, 0.09, 7, (rnd, color) => {
    const bulge = rnd() < 0.18;
    const r = bulge ? Math.pow(rnd(), 1.6) * 2.4 : Math.pow(rnd(), 0.75) * 10.5;
    const spread = () => (rnd() - 0.5) * (rnd() - 0.5) * (bulge ? 2 : 2.6);
    const angle = bulge || rnd() < 0.25 ? rnd() * 6.283 : (Math.floor(rnd() * 4) * Math.PI) / 2 + r * 0.55 + spread() * 0.5;
    color.setHSL(r < 2.5 ? 0.1 : 0.6 + rnd() * 0.08, 0.7, (r < 2.5 ? 0.42 : 0.3) + rnd() * 0.2);
    return [-1 + Math.cos(angle) * r + spread(), spread() * Math.max(0.2, 1 - r / 14), Math.sin(angle) * r + spread()];
  });
}

// En vol, la carte est agrandie autour du vaisseau : une case mesure 3 000 unités
const FLIGHT = 3000;
const PLANET_SIZE = 0.5; // planètes en vol (rayon ≈ 200 unités, le vaisseau en fait 19)
const ARRIVAL = 850; // distance de sortie d'hyperespace

export function createGalaxyView(ctx, data, onBack) {
  const renderer = ctx.renderer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.01, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.maxDistance = 80;
  controls.minDistance = 0.35;
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const light = new THREE.DirectionalLight(0xfff2dd, 2.2);
  scene.add(light);
  const dot = sprite();
  const ship = ctx.ship;
  const hyperspace = new Hyperspace(scene);
  let flying = false;
  let home = null; // place du vaisseau dans le système solaire
  const at = (w) => w.position.clone().multiplyScalar(FLIGHT);

  const world = document.getElementById("world");
  const ui = document.createElement("div");
  ui.id = "galaxy-ui";
  ui.className = "game-ui hidden";
  ui.innerHTML = `
    <div class="galaxy-labels"></div>
    <header class="galaxy-head"><strong></strong><p></p><small></small></header>
    <div class="galaxy-tools">
      <button type="button" data-back>${t("↩ Retour au système solaire", "↩ Back to the solar system")}</button>
      <button type="button" data-view></button>
      <button type="button" data-list></button>
      <input type="search" placeholder="${t("Chercher un monde…", "Find a world…")}" aria-label="${t("Chercher un monde", "Find a world")}">
      <button type="button" data-map aria-pressed="true"></button>
      <ul></ul>
    </div>
    <article class="galaxy-card hidden" aria-live="polite"><h3></h3><small></small><p></p></article>`;
  world.append(ui);
  const $ = (s) => ui.querySelector(s);
  const labels = $(".galaxy-labels"), list = $("ul"), search = $("input"), card = $(".galaxy-card");
  $("[data-back]").addEventListener("click", () => onBack());
  // Quadrillage, régions et routes : affichés ou non
  const mapButton = $("[data-map]");
  let chart = null, showChart = true;
  const showMap = () => {
    mapButton.textContent = showChart ? t("🗺 Masquer la carte", "🗺 Hide the map") : t("🗺 Afficher la carte", "🗺 Show the map");
    mapButton.setAttribute("aria-pressed", showChart);
    if (chart) chart.visible = showChart;
  };
  const viewButton = $("[data-view]"), listButton = $("[data-list]");
  viewButton.addEventListener("click", () => { setFlying(!flying); viewButton.blur(); });
  listButton.addEventListener("click", () => {
    listButton.setAttribute("aria-expanded", ui.classList.toggle("list-open"));
    listButton.blur();
  });

  // Vol ou carte : la même scène, à deux échelles
  function setFlying(on) {
    flying = on;
    ui.classList.toggle("flying", on);
    ui.classList.remove("list-open");
    document.body.classList.toggle("galaxy-flight", on);
    viewButton.textContent = on ? t("🗺 Voir la carte", "🗺 Open the map") : t("🚀 Piloter", "🚀 Fly");
    listButton.textContent = t("📍 Destinations", "📍 Destinations");
    listButton.setAttribute("aria-expanded", "false");
    ship.keys.clear();
    ship.cancelWarp();
    group.scale.setScalar(on ? FLIGHT : 1);
    ship.group.visible = on;
    if (ship.engineTrail) ship.engineTrail.visible = on;
    controls.enabled = !on;
    camera.near = on ? 1 : 0.01;
    camera.far = on ? 1e6 : 2000;
    camera.fov = 48;
    camera.updateProjectionMatrix();
    worlds.forEach((w) => {
      w.planet.scale.setScalar(on ? PLANET_SIZE : 1);
      w.halo.scale.setScalar(on ? 0.18 : 0.6);
    });
    // De près, les étoiles restent des points de taille fixe
    group.traverse((o) => {
      if (!o.isPoints) return;
      o.userData.size ??= o.material.size;
      o.material.sizeAttenuation = !on;
      o.material.size = on ? 2 * renderer.getPixelRatio() : o.userData.size;
      o.material.needsUpdate = true;
    });
    chart?.children.forEach((o) => { if (o.isSprite) o.visible = !on; });
    if (route) route.visible = !on;
    if (on) {
      light.position.set(1, 0.6, 1);
      ship.snapCamera = true;
    } else {
      controls.target.set(-1, 0, 1);
      const phone = window.innerWidth <= 820;
      const far = (phone ? 1.7 : 1) * (disc ? 1 : 0.45);
      if (!disc) controls.target.set(0, 0, 0);
      camera.position.set(0, 17 * far, 17 * far).add(controls.target);
    }
  }

  function placeShip(position, facing) {
    ship.group.position.copy(position);
    ship.velocity.set(0, 0, 0);
    ship.speed = 0;
    ship.roll = 0;
    ship.lookAt(facing);
    resetTrail();
  }

  // La traînée ne doit pas relier les deux univers
  function resetTrail() {
    if (!ship.engineTrail) return;
    const p = ship.group.position;
    for (let i = 0; i < ship.trailCount; i++) p.toArray(ship.trailWorld, i * 3);
    ship.trailAges.fill(1);
    ship.engineTrail.geometry.attributes.position.needsUpdate = true;
    ship._camShipPos = null;
    ship.snapCamera = true;
  }
  mapButton.addEventListener("click", () => { showChart = !showChart; showMap(); });

  let group = null;
  let worlds = [];
  let selected = null;
  let dust = null; // poussière d'étoiles de la spirale
  let disc = null; // vue peinte de la galaxie
  let route = null;

  const name = (w) => (LANG === "en" && w.nameEn) || w.name;

  // Choisir un monde : saut hyperespace jusqu'à lui
  function select(w) {
    if (!flying) setFlying(true);
    ui.classList.remove("list-open");
    describe(w);
    const target = at(w);
    if (ship.group.position.distanceTo(target) > ARRIVAL * 1.3) ship.warpTo(target, ARRIVAL, () => ship.lookAt(target));
    else ship.lookAt(target);
  }

  function describe(w) {
    const from = selected;
    selected = w;
    worlds.forEach((o) => o.label.classList.toggle("active", o === w));
    if (route) { route.geometry.dispose(); route.material.dispose(); group.remove(route); route = null; }
    let trip = "";
    if (from && from !== w) {
      route = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from.position, w.position]), new THREE.LineBasicMaterial({ color: 0xffd166 }));
      route.visible = !flying;
      group.add(route);
      const ly = from.grid
        ? from.position.distanceTo(w.position) * SQUARE_LY
        : skyPosition(from).setLength(from.ly).distanceTo(skyPosition(w).setLength(w.ly));
      trip = `${t("Depuis", "From")} ${name(from)} : ${t("environ", "about")} ${Math.round(ly).toLocaleString(LOCALE)} ${t("années-lumière", "light years")}.`;
    }
    ui.classList.add("has-card");
    card.classList.remove("hidden");
    card.querySelector("h3").textContent = name(w);
    card.querySelector("small").textContent = w.grid
      ? `${w.region[LANG]} · ${t("case", "grid")} ${w.grid}`
      : `${w.star[LANG]} · ${w.ly ? `${w.ly.toLocaleString(LOCALE)} ${t("années-lumière du Soleil", "light years from the Sun")}` : t("chez nous", "home")}`;
    card.querySelector("p").textContent = `${w[LANG]} ${trip}`.trim();
  }

  function filter() {
    const q = search.value.trim().toLowerCase();
    worlds.forEach((w) => { w.item.hidden = !name(w).toLowerCase().includes(q); });
  }
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => {
    const first = e.key === "Enter" && worlds.find((w) => !w.item.hidden);
    if (first) { search.blur(); select(first); }
  });

  function clear() {
    if (!group) return;
    group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material?.map && o.material.map !== dot) o.material.map.dispose();
      o.material?.dispose();
    });
    scene.remove(group);
    group = route = selected = null;
    labels.textContent = list.textContent = search.value = "";
    card.classList.add("hidden");
    ui.classList.remove("has-card");
  }

  // Remplace la texture dessinée par l'image de img/gen/, si elle existe
  function paint(material, file, done) {
    const owner = group;
    loadGen(file).then((tex) => {
      if (!tex) return;
      if (owner !== group) return tex.dispose(); // la carte a été fermée entre-temps
      material.map?.dispose();
      material.map = tex;
      material.needsUpdate = true;
      done?.();
    });
  }

  function open(id) {
    clear();
    const starwars = id === "starwars";
    group = new THREE.Group();
    scene.add(group);
    const phone = window.innerWidth <= 820;

    $("header strong").textContent = starwars ? t("La galaxie de Star Wars", "The Star Wars galaxy") : t("L'univers de Dune", "The Dune universe");
    $("header small").textContent = t(`${["KeyW", "KeyA", "KeyS", "KeyD"].map(touche).join(" ")} : piloter · Maj : boost · ↑ / ↓ : altitude · Espace : stop · clique un monde pour y sauter`, `${["KeyW", "KeyA", "KeyS", "KeyD"].map(touche).join(" ")}: fly · Shift: boost · ↑ / ↓: altitude · Space: stop · click a world to jump there`);
    $("header p").textContent = starwars
      ? t("Les mondes sont placés dans leur case de la grille galactique officielle ; les régions et les routes sont schématiques. Carte de fan, non affiliée à Lucasfilm ni à Disney.", "Worlds sit in their square of the official galactic grid; regions and lanes are schematic. Fan-made map, not affiliated with Lucasfilm or Disney.")
      : t("Dune se déroule dans notre Voie lactée : voici ses mondes autour de vraies étoiles, dans leur vraie direction (distances resserrées). Carte de fan, non affiliée aux ayants droit.", "Dune takes place in our own Milky Way: its worlds orbit real stars, shown in their true direction (distances compressed). Fan-made map, not affiliated with the rights holders.");

    if (starwars) {
      dust = spiral(phone ? 30000 : 90000, dot);
      group.add(dust);
      // Vue peinte de la galaxie, sous les étoiles ; sans elle, les points suffisent
      disc = new THREE.Mesh(new THREE.PlaneGeometry(23.5, 23.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      disc.position.set(-1, -0.25, 0);
      disc.visible = false;
      group.add(disc);
      const painted = disc;
      paint(painted.material, "gx/galaxie", () => { painted.visible = true; });
      chart = galaxyMap(phone ? 1.6 : 1);
      group.add(chart);
    } else {
      dust = null;
      disc = null;
      chart = null;
      // Ciel de fond et lignes qui relient chaque étoile au Soleil
      group.add(galaxyPoints(phone ? 4000 : 9000, dot, 0.22, 11, (rnd, color) => {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(30 + rnd() * 50);
        color.setHSL(0.55 + rnd() * 0.15, 0.4, 0.35 + rnd() * 0.3);
        return v.toArray();
      }));
    }

    mapButton.classList.toggle("hidden", !starwars);
    showMap();

    const shared = {};
    worlds = data[id].map((w) => {
      const position = starwars ? gridPosition(w.grid) : skyPosition(w);
      if (starwars) {
        // Plusieurs mondes d'une même case : on les écarte un peu
        const n = (shared[w.grid] = (shared[w.grid] || 0) + 1) - 1;
        if (n) position.x += 0.42 * Math.cos(n * 2.1), (position.z += 0.42 * Math.sin(n * 2.1));
      }
      const planet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 40, 28), new THREE.MeshStandardMaterial({ map: planetTexture(w.kind, hash(w.name)), roughness: 0.9 }));
      planet.position.copy(position);
      group.add(planet);
      // La Terre garde sa vraie carte
      paint(planet.material, w.name === "Terre" ? "planets/earth" : `gx/${w.kind}`);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: PALETTES[w.kind][2], transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.copy(position);
      halo.scale.setScalar(0.6);
      group.add(halo);
      if (!starwars && w.ly) {
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), position]), new THREE.LineBasicMaterial({ color: 0x2c5578, transparent: true, opacity: 0.7 })));
      }
      return { ...w, position, planet, halo };
    });

    worlds.forEach((w) => {
      w.label = document.createElement("button");
      w.label.type = "button";
      w.label.textContent = name(w);
      w.label.addEventListener("click", () => select(w));
      labels.append(w.label);
    });
    [...worlds].sort((a, b) => name(a).localeCompare(name(b))).forEach((w) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = name(w);
      b.addEventListener("click", () => select(w));
      li.append(b);
      list.append(li);
      w.item = li;
    });

    ui.classList.remove("hidden");

    // Le vaisseau passe d'une scène à l'autre
    home ||= { position: ship.group.position.clone(), yaw: ship.yaw, pitch: ship.pitch };
    scene.add(ship.group);
    if (ship.engineTrail) scene.add(ship.engineTrail);
    setFlying(true);
    const start = worlds.find((w) => w.name === (starwars ? "Coruscant" : "Terre")) || worlds[0];
    placeShip(at(start).add(new THREE.Vector3(150, 220, ARRIVAL)), at(start));
    describe(start);
    update(0);
  }

  const size = new THREE.Vector2(), v = new THREE.Vector3();
  function update(dt) {
    renderer.getSize(size);
    if (camera.aspect !== size.x / size.y) {
      camera.aspect = size.x / size.y;
      camera.updateProjectionMatrix();
    }
    if (flying) return fly(dt);
    controls.update();
    // De près, les grains du disque s'affinent pour ne pas devenir des bulles
    if (dust) dust.material.size = 0.09 * THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) / 14, 0.12, 1);
    // De près, l'image serait floue : elle s'efface
    if (disc) disc.material.opacity = 0.7 * THREE.MathUtils.clamp((camera.position.distanceTo(controls.target) - 2) / 10, 0.1, 1);
    chart?.userData.fade(camera.position.distanceTo(controls.target));
    worlds.forEach((w) => { w.planet.rotation.y += dt * 0.25; });
    renderer.render(scene, camera);
    place(1);
  }

  function fly(dt) {
    ship.update(dt, true);
    // On ne traverse pas les planètes
    let near = null, nearest = Infinity;
    worlds.forEach((w) => {
      w.planet.rotation.y += dt * 0.05;
      const center = at(w), d = ship.group.position.distanceTo(center);
      if (d < nearest) [near, nearest] = [w, d];
      if (d < 270 && !ship.isWarping) ship.group.position.sub(center).setLength(270).add(center);
    });
    ship.updateChaseCamera(camera, dt);
    // La lumière vient de derrière la caméra : le monde visé se montre de jour
    light.position.copy(camera.position).sub(ship.group.position).add(v.set(18, 10, 0));
    hyperspace.update(dt, ship, camera, true);
    if (disc) disc.material.opacity = 0; // de l'intérieur, l'image ferait un sol
    chart?.userData.fade(5);
    ctx.audio?.updateFlight({ speed: ship.speed / ship.baseMaxSpeed, throttle: ship.throttle, braking: ship.isBraking, warp: ship.isWarping ? ship.warpPhase : null, warpT: ship.warpPhaseT, boosting: ship.isBoosting, presence: 1 });
    // La fiche du monde s'ouvre à l'approche et se range quand on s'éloigne
    if (!ship.isWarping) {
      // La fiche ne change que si l'on s'est éloigné du monde affiché
      if (nearest < 1500 && near !== selected && (!selected || ship.group.position.distanceTo(at(selected)) > 1500)) describe(near);
      const show = nearest < 2200;
      card.classList.toggle("hidden", !show);
      ui.classList.toggle("has-card", show);
    }
    renderer.render(scene, camera);
    place(FLIGHT);
  }

  function place(scale) {
    // Étiquettes : on masque celles qui se chevaucheraient, la sélection d'abord
    const taken = [];
    [...worlds].sort((a, b) => (b === selected) - (a === selected)).forEach((w) => {
      v.copy(w.position);
      v.y += scale === 1 ? 0.16 : 0.085;
      v.multiplyScalar(scale).project(camera);
      const x = (v.x * 0.5 + 0.5) * size.x, y = (0.5 - v.y * 0.5) * size.y;
      const show = v.z < 1 && !taken.some(([a, b]) => Math.abs(a - x) < 76 && Math.abs(b - y) < 17);
      w.label.hidden = !show || (flying && ship.isWarping);
      if (!show) return;
      taken.push([x, y]);
      w.label.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
    });
  }

  return {
    open,
    update,
    close() {
      ship.cancelWarp();
      ship.isWarping = false;
      ship.warpPhase = null;
      hyperspace.mesh.visible = false;
      flying = false;
      document.body.classList.remove("galaxy-flight");
      // Retour du vaisseau là où il était
      ship.group.visible = true;
      ctx.scene.add(ship.group);
      if (ship.engineTrail) { ship.engineTrail.visible = true; ctx.scene.add(ship.engineTrail); }
      if (home) {
        ship.group.position.copy(home.position);
        ship.yaw = home.yaw;
        ship.pitch = home.pitch;
        ship.velocity.set(0, 0, 0);
        ship.speed = 0;
        ship.updateTransform();
        resetTrail();
        home = null;
      }
      controls.enabled = false;
      ui.classList.add("hidden");
      clear();
      worlds = [];
    },
  };
}
