import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Planet } from "./Planet.class.js";
import { Spaceship } from "./Ship.class.js";
import { createOrbit } from "./Orbite.js";
import { setupCockpit } from "./Cockpit.js";
import { DeepSpace } from "./DeepSpace.js";
import { NasaGallery } from "./NasaGallery.js";
import { LaunchSequence } from "./LaunchSequence.js";
import { setupMobile } from "./Mobile.js";
import { setupRadio } from "./Radio.js";
import { setupMarguerite } from "./Marguerite.js";
import { setupPostcard } from "./Postcard.js";
import { setupCarnet } from "./Carnet.js";
import { setupRealScale } from "./RealScale.js";
import { setupAges } from "./Ages.js";
import { setupBlackHole } from "./BlackHole.js";
import { setupWormhole } from "./Wormhole.js";
import { setupAsteroidRush } from "./AsteroidRush.js";
import { Atmosphere } from "./Atmosphere.js";
import { Hyperspace } from "./Hyperspace.js";
import { LaunchAudio } from "./LaunchAudio.js";
import { upgrade, loadWithFallback, preload } from "./TextureLibrary.js";
import { t, LOCALE, bodyName, loadTranslations } from "./i18n.js";

// --- CONFIGURATION ---
const planetsList = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
];

let isPaused = false;
let orbit = null; // mise en orbite terrestre après le décollage
let timeScale = 1.0;
let daysIncrement = 0;
let simDate = new Date();
const dateDisplay = document.getElementById("date-display");

let renderer, composer, bloomPass, scene, camera, controls, sun;
let planetObjects = [];
let focusedPlanet = null;
let asteroidData = [];
let kuiperBelt;
let mainAsteroidBelt;

// Nouveaux systèmes : Vaisseau + Espace Profond + Galerie NASA
let spaceship = null;
let cockpit = null;
let deepSpace = null;
let nasaGallery = null;
let launchSequence = null;
let launchAudio = null;
let lostCow = null;
let hyperspace = null;
let atmosphere = null;
let ages = null;
let blackHole = null;
let asteroidRush = null;
let wormhole = null;
let realScale;
let destinationsData = { telescopes: {}, destinations: [] };

let cameraMode = "pilot"; // "pilot" (vaisseau) | "orbit" (caméra libre SolarSys)
let activeTarget = null; // { name, object3D, color, data, isPoi }
let nearbyPoi = null;
let currentSector = "SYSTÈME SOLAIRE";
let sectorToastTimer = null;

// Glisser souris pour orienter le vaisseau en mode pilotage
let isDraggingLook = false;
let lastMouseX = 0;
let lastMouseY = 0;

let labels = [];
// Affichage : un seul bouton fait défiler ces cinq modes
const VIEW_MODES = [
  { labels: true, orbits: false, name: t("NOMS", "NAMES") },
  { labels: true, orbits: true, name: t("NOMS + ORBITES", "NAMES + ORBITS") },
  { labels: false, orbits: true, name: t("ORBITES", "ORBITS") },
  { labels: false, orbits: false, name: t("SANS REPÈRES", "NO GUIDES") },
  { labels: false, orbits: false, bare: true, name: t("SANS MENUS", "NO MENUS") },
];
let viewMode = 1; // noms et orbites, pour se repérer en arrivant
let showLabels = true;
let wasBare = false;

let lastFrameTime = performance.now();

const SETTINGS = {
  globalSpeed: 1.5,
  planetScale: 1.5,
  auUnits: 2550, // 1 UA : distances en racine carrée, ordre et écarts restent lisibles
  sunRadius: 300,
};

const SCALING_SYSTEM = {
  radius: (km) => {
    const raw = (km / 1200) * SETTINGS.planetScale;
    return km < 4000 ? raw * 1.5 : raw;
  },
  distance: (km) => {
    if (km === 0) return 0;
    const au = km / 149600000;
    return SETTINGS.auUnits * Math.sqrt(au);
  },
  // Lunes : éloignement en rayons de la planète, adouci par une racine carrée
  satelliteDistance: (km, parentKm, parentRadius) => parentRadius * 2 * Math.sqrt(km / parentKm),
  orbitalSpeed: (days) => {
    return ((100 / Math.sqrt(days)) * 0.005 * SETTINGS.globalSpeed) / 100;
  },
  rotationSpeed: (hours) => {
    const h = Math.abs(hours);
    if (h === 0) return 0;
    return (24 / h) * 0.005;
  },
};

function init() {
  const container = document.getElementById("world");

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();

  // Far plane étendu à 1 500 000 pour accueillir l'espace profond & extragalactique
  camera = new THREE.PerspectiveCamera(
    48,
    container.clientWidth / container.clientHeight,
    0.5,
    1500000
  );
  camera.position.set(1600, 1250, 11000);

  // Post-processing cinématique : UnrealBloomPass calibré pour le Soleil, moteurs, nébuleuses & galaxies
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(container.clientWidth, container.clientHeight),
    0.42, // intensité douce et cinématique
    0.5,  // rayon de diffusion
    0.82  // seuil élevé : seules les vraies sources lumineuses blooment
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  atmosphere = new Atmosphere(scene, composer, { mobile: window.matchMedia("(pointer: coarse)").matches });

  // Lumière stellaire ambiante + hémisphérique pour que chaque texture reste riche et lisible
  const ambientLight = new THREE.AmbientLight(0x9fb4d6, 0.85);
  scene.add(ambientLight);
  const hemiLight = new THREE.HemisphereLight(0xdcebff, 0x2c3e55, 0.55);
  scene.add(hemiLight);

  createStarfield();
  createMainAsteroidBelt();
  createKuiperBelt();

  // Vaisseau spatial pilotable + traînée ionique en espace monde
  spaceship = new Spaceship(renderer);
  spaceship.attachToScene(scene);
  hyperspace = new Hyperspace(scene);
  orbit = createOrbit(spaceship);

  // Audio procédural & séquence de décollage vertical depuis la Normandie vers l'espace
  launchAudio = new LaunchAudio();
  launchSequence = new LaunchSequence(renderer, spaceship, onLaunchComplete, launchAudio);
  setupSoundButtons();
  setupMobile(spaceship);

  // Contrôles Orbite (actifs en mode "orbit")
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxDistance = 300000;
  controls.enabled = false;

  // Événements souris pour orienter le vaisseau en mode pilotage
  setupPilotMouseLook(renderer.domElement);

  // D'abord le décor du départ, derrière la barre de chargement ; ensuite seulement
  // les planètes et l'espace profond, pendant que le visiteur découvre la Normandie
  const decor = preload(
    ["horizon", "trees-atlas", "pad-concrete", "colombage", "terrain", "grass", "cloud-1", "cloud-2", "cloud-3", "cloud-4"],
    (p) => window.boot?.progress(p)
  );
  const patience = new Promise((resolve) => setTimeout(resolve, 9000)); // réseau très lent
  const ready = Promise.race([decor, patience]).then(
    // deux images dessinées avant de lever le voile
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  ready.then(() => window.boot?.done());

  ready.then(() => Promise.all([loadPlanets(), loadDestinations()])).then(() => {
    deepSpace.earth = planetObjects.find((p) => p.data.name === "earth")?.mesh;
    deepSpace.followEarth();
    setupUI();
    createLabels();
    setViewMode(viewMode);
    setCameraMode("pilot");
    // Oriente la première cible vers l'Observatoire L2 (Roman & JWST) pour guider le joueur
    if (deepSpace && deepSpace.poiObjects.length > 0) {
      const l2 = deepSpace.poiObjects[0];
      activeTarget = {
        name: l2.data.name,
        object3D: l2.mesh,
        color: l2.data.color,
        data: l2.data,
        isPoi: true,
        follow: l2.nearEarth,
      };
      highlightMenuButton("poi", l2.data.id);
      openMenuSection("universe"); // au départ, on montre l’Univers
    }
    setupRadio(getExploreContext());
    lostCow = setupMarguerite(getExploreContext());
    setupPostcard(getExploreContext());
    setupCarnet(getExploreContext());
    ages = setupAges(getExploreContext());
    blackHole = setupBlackHole(getExploreContext());
    asteroidRush = setupAsteroidRush(getExploreContext());
    wormhole = setupWormhole(getExploreContext());
    realScale = setupRealScale({ ...getExploreContext(), controls, bloomPass });
    cockpit = setupCockpit({ camera, ship: spaceship, container: document.getElementById("world"), onChange: onWindowResize });
    applyDebugParams();
  });

  window.addEventListener("resize", onWindowResize);
  window.addEventListener("keydown", onGlobalKeydown);
  updateDateDisplay();

  document.body.classList.add("launching");
  onWindowResize();
  launchSequence.start();
  animate();
}

// Ce que les jeux et outils d'exploration ont besoin de connaître
function getExploreContext() {
  return {
    renderer,
    scene,
    camera,
    planets: planetObjects,
    pois: deepSpace.poiObjects,
    audio: launchAudio,
    ship: spaceship,
    position: () => (cameraMode === "pilot" ? spaceship.group.position : camera.position),
    sector: () => currentSector,
    render: () => composer.render(),
    composer,
    piloting: () => cameraMode === "pilot" && !asteroidRush?.active && !nasaGallery?.isOpen,
    pilot: () => { if (cameraMode !== "pilot") setCameraMode("pilot"); document.getElementById("planet-info-panel")?.classList.add("hidden"); },
    approach: getSunlitApproachPoint,
    // Cible libre (ex. le trou de ver)
    aim: (name, object3D, color, id) => {
      focusedPlanet = null;
      activeTarget = { name, object3D, color, data: { id }, isPoi: false };
      highlightMenuButton("poi", id);
    },
    // Arrivée sans saut : la planète devient la cible
    arrive: (planet) => {
      focusedPlanet = planet;
      activeTarget = { name: bodyName(planet.data.name), object3D: planet.mesh, color: "#00d2ff", data: planet.data, isPoi: false };
      highlightMenuButton(null, null);
    },
    beltRadius: SCALING_SYSTEM.distance(430000000),
  };
}

// Mode debug : ?skip=1 passe le décollage, &goto=<destination|planète> y place le vaisseau
function applyDebugParams() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("skip")) return;
  if (launchSequence.isActive) launchSequence.finish();
  if (params.get("view") === "cockpit") setCameraMode("cockpit");
  if (params.has("galaxy")) wormhole.cross(params.get("galaxy"));
  const goto = params.get("goto");
  if (!goto) return;
  // &goto=trappist-1:e vise une planète d'un autre système
  const [systemId, letter] = goto.split(":");
  const system = deepSpace?.poiObjects.find((p) => p.data.id === systemId);
  const body = system?.bodies?.find((b) => b.data.letter === letter);
  if (body) {
    travelToExoplanet(system, body);
    spaceship.warpDuration = 0.001;
    return;
  }
  const poi = deepSpace?.poiObjects.find((p) => p.data.id === goto);
  const planet = planetObjects.find((p) => p.data.name === goto);
  if (poi) travelToPoi(poi);
  else if (planet) {
    isPaused = true; // sinon la planète s'éloigne après l'arrivée
    focusOnPlanet(planet);
  }
  if (spaceship.isWarping) spaceship.warpDuration = 0.001;
}

function setupSoundButtons() {
  const btns = [
    document.getElementById("btn-launch-sound"),
    document.getElementById("btn-sound-toggle"),
  ].filter(Boolean);

  const refresh = (on) => {
    btns.forEach((btn) => {
      btn.textContent = on ? t("SON : ACTIF", "SOUND: ON") : t("SON : ACTIVER", "SOUND: OFF");
      btn.classList.toggle("sound-on", on);
    });
  };

  btns.forEach((btn) => {
    // Le tout premier appui déverrouille l'audio : on retient l'état affiché avant lui
    let wasOn = false;
    btn.addEventListener("pointerdown", () => { wasOn = launchAudio.unlocked && !launchAudio.muted; });
    btn.addEventListener("click", () => {
      launchAudio.setMuted(wasOn);
      wasOn = !wasOn;
      refresh(wasOn);
    });
  });

  launchAudio.onUnlock = () => refresh(!launchAudio.muted);
  refresh(false);
}

function onLaunchComplete() {
  document.body.classList.remove("launching");
  onWindowResize();
  lastFrameTime = performance.now();
  setCameraMode("pilot");
  orbit?.start();
  if (spaceship) spaceship.updateChaseCamera(camera, 1);
}

function loadPlanets() {
  return Promise.all([fetch("data/planets.json").then((res) => res.json()), loadTranslations()])
    .then(([data, en]) => {
      data.planets.forEach((p) => p.info && Object.assign(p.info, en?.planets?.[p.name]));
      const loader = new THREE.TextureLoader();

      data.planets.forEach((rawPlanetData) => {
        const planet = new Planet(rawPlanetData, SCALING_SYSTEM);
        planetObjects.push(planet);
        scene.add(planet.mesh);
        scene.add(planet.orbitLine);

        if (rawPlanetData.name === "sun") {
          sun = planet.mesh;
          // Halo lumineux du Soleil (généré localement, sans dépendance réseau)
          const glowCanvas = document.createElement("canvas");
          glowCanvas.width = glowCanvas.height = 128;
          const gctx = glowCanvas.getContext("2d");
          const ggrad = gctx.createRadialGradient(64, 64, 2, 64, 64, 64);
          ggrad.addColorStop(0, "rgba(255,255,255,1)");
          ggrad.addColorStop(0.25, "rgba(255,225,150,0.75)");
          ggrad.addColorStop(0.6, "rgba(255,150,40,0.22)");
          ggrad.addColorStop(1, "rgba(255,120,0,0)");
          gctx.fillStyle = ggrad;
          gctx.fillRect(0, 0, 128, 128);
          const textureGlow = new THREE.CanvasTexture(glowCanvas);
          const spriteMaterial = new THREE.SpriteMaterial({
            map: textureGlow,
            color: 0xffaa00,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(spriteMaterial);
          sprite.scale.set(planet.visualRadius * 3.8, planet.visualRadius * 3.8, 1);
          sun.add(sprite);
        }

        if (rawPlanetData.name === "earth") {
          daysIncrement = (planet.orbitSpeed * 365.25) / (2 * Math.PI);
        }
      });
    });
}

function loadDestinations() {
  return Promise.all([fetch("data/destinations.json").then((res) => res.json()), loadTranslations()])
    .then(([data, en]) => {
      data.destinations.forEach((d) => Object.assign(d, en?.destinations?.[d.id]));
      Object.entries(data.telescopes).forEach(([id, tel]) => Object.assign(tel, en?.telescopes?.[id]));
      destinationsData = data;
      deepSpace = new DeepSpace(scene, data.destinations);
      nasaGallery = new NasaGallery(data.telescopes);
    })
    .catch((err) => {
      console.error("Erreur chargement destinations:", err);
      destinationsData = { telescopes: {}, destinations: [] };
      deepSpace = new DeepSpace(scene, []);
      nasaGallery = new NasaGallery({});
    });
}

function createStarfield() {
  const geometry = new THREE.SphereGeometry(650000, 64, 64);
  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    color: 0x000000,
  });
  const starfield = new THREE.Mesh(geometry, material);
  // Voie lactée en diagonale plutôt que dans le plan des orbites
  starfield.rotation.set(0.25, 0.6, 0.42);
  scene.add(starfield);
  loadWithFallback("skybox", "img/galaxy_starfield.png").then((result) => {
    if (!result) return;
    material.map = result.tex;
    material.color.setHex(result.old ? 0xc2d1e8 : 0xb8c0d0);
    material.needsUpdate = true;
  });
}

// Trois formes de rochers : sommets déplacés selon leur position (pas de fissures)
function makeRockGeometries(radius) {
  return [1, 2, 3].map((seed) => {
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = Math.sin(v.x * 12.9898 / radius + v.y * 78.233 / radius + v.z * 37.719 / radius + seed * 5.1) * 43758.5453;
      v.multiplyScalar(0.7 + (n - Math.floor(n)) * 0.55);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

// Répartit les instances entre les trois formes, sans en augmenter le nombre
function makeBelt(geometries, material, count) {
  const group = new THREE.Group();
  geometries.forEach((g) => group.add(new THREE.InstancedMesh(g, material, Math.ceil(count / geometries.length))));
  group.setAt = (i, matrix, color) => {
    const mesh = group.children[i % geometries.length];
    const j = Math.floor(i / geometries.length);
    mesh.setMatrixAt(j, matrix);
    mesh.setColorAt(j, color);
  };
  return group;
}

function upgradeRockMaterial(material) {
  upgrade(material, "map", "asteroid", {}, (tex) => {
    if (material.emissiveMap) material.emissiveMap = tex;
  });
  upgrade(material, "bumpMap", "asteroid-bump", { color: false }, () => (material.bumpScale = 0.8));
}

function createMainAsteroidBelt() {
  // Ceinture principale d'astéroïdes entre Mars (~228M km) et Jupiter (~778M km)
  const count = 2400;
  const innerRadius = SCALING_SYSTEM.distance(330000000);
  const outerRadius = SCALING_SYSTEM.distance(540000000);

  const geometries = makeRockGeometries(1.6);
  const loader = new THREE.TextureLoader();
  const rockTexture = loader.load("img/asteroid.jpg");
  rockTexture.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.MeshStandardMaterial({
    map: rockTexture,
    roughness: 0.92,
    metalness: 0.08,
    color: 0xbcb3a8,
  });

  mainAsteroidBelt = makeBelt(geometries, material, count);
  upgradeRockMaterial(material);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = innerRadius + Math.random() * (outerRadius - innerRadius);
    const y = (Math.random() - 0.5) * (radius * 0.035);
    dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    dummy.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );
    const s = 0.5 + Math.random() * 2.2;
    dummy.scale.set(s, s * (0.6 + Math.random() * 0.5), s);
    dummy.updateMatrix();

    const g = 0.55 + Math.random() * 0.45;
    color.setRGB(g, g * 0.93, g * 0.85);
    mainAsteroidBelt.setAt(i, dummy.matrix, color);
  }

  scene.add(mainAsteroidBelt);
}

function createKuiperBelt() {
  const count = 8000;
  const startKm = 5000000000;
  const endKm = 6000000000;

  const innerRadius = SCALING_SYSTEM.distance(startKm);
  const outerRadius = SCALING_SYSTEM.distance(endKm);

  const geometries = makeRockGeometries(2);
  const loader = new THREE.TextureLoader();
  const rockTexture = loader.load("img/asteroid.jpg");

  const material = new THREE.MeshStandardMaterial({
    map: rockTexture,
    emissiveMap: rockTexture,
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
    roughness: 0.85,
    metalness: 0.15,
    color: 0xaaaaaa,
  });

  kuiperBelt = makeBelt(geometries, material, count);
  upgradeRockMaterial(material);
  asteroidData = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = innerRadius + Math.random() * (outerRadius - innerRadius);
    const y = (Math.random() - 0.5) * (radius * 0.02);

    dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    dummy.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );

    const scale = 0.7 + Math.random() * 2.8;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();

    const grayLevel = 0.5 + Math.random() * 0.5;
    color.setRGB(grayLevel, grayLevel * 0.9, grayLevel * 0.8);
    kuiperBelt.setAt(i, dummy.matrix, color);

    asteroidData.push({
      id: i,
      dummy: dummy.clone(),
      rotationSpeed: {
        x: (Math.random() - 0.5) * 0.02,
        y: (Math.random() - 0.5) * 0.02,
        z: (Math.random() - 0.5) * 0.02,
      },
    });
  }

  scene.add(kuiperBelt);
}

function createLabels() {
  const container = document.getElementById("world");

  function addLabel(name, object3D, radiusOffset = 0, extraClass = "") {
    if (!object3D) return;
    const div = document.createElement("div");
    div.className = "planet-label" + (extraClass ? ` ${extraClass}` : "");
    if (showLabels) div.classList.add("visible");
    div.textContent = bodyName(name);
    container.appendChild(div);

    labels.push({
      element: div,
      mesh: object3D,
      offsetY: radiusOffset,
    });
  }

  // Labels planètes et satellites
  planetObjects.forEach((p) => {
    if (!p || !p.data || !p.mesh) return;
    addLabel(p.data.name, p.mesh, p.visualRadius + 50);

    if (p.satellites && p.satellites.length > 0) {
      p.satellites.forEach((sat) => {
        if (sat && sat.data && sat.mesh) {
          addLabel(sat.data.name, sat.mesh, 30, "satellite-label");
        }
      });
    }
  });

  // Label ceinture de Kuiper
  if (kuiperBelt) {
    const dummyLabelPoint = new THREE.Object3D();
    dummyLabelPoint.position.set(SCALING_SYSTEM.distance(5500000000), 0, 0);
    kuiperBelt.add(dummyLabelPoint);
    addLabel(t("Ceinture de Kuiper", "Kuiper Belt"), dummyLabelPoint, 500, "satellite-label");
  }

  // Labels des Points d'Intérêt de l'espace profond
  if (deepSpace) {
    deepSpace.poiObjects.forEach((poi) => {
      addLabel(
        poi.data.name,
        poi.mesh,
        poi.data.visualRadius * 1.1 + 180,
        "poi-label"
      );
    });
  }
}

function updateLabelsPosition() {
  if (!showLabels) {
    labels.forEach((item) => {
      item.element.style.display = "none";
    });
    return;
  }

  const tempV = new THREE.Vector3();
  const container = document.getElementById("world");
  const width = container.clientWidth;
  const height = container.clientHeight;

  labels.forEach((item) => {
    item.mesh.updateWorldMatrix(true, false);
    item.mesh.getWorldPosition(tempV);
    tempV.y += item.offsetY;
    tempV.project(camera);

    // tempV.z entre -1 et 1 signifie devant la caméra
    if (tempV.z > -1 && tempV.z < 1) {
      const x = (tempV.x * 0.5 + 0.5) * width;
      const y = (tempV.y * -0.5 + 0.5) * height;
      item.element.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
      item.element.style.display = "block";
    } else {
      item.element.style.display = "none";
    }
  });
}

function animateAsteroids() {
  if (mainAsteroidBelt) {
    mainAsteroidBelt.rotation.y += 0.00025 * timeScale;
  }
  if (!kuiperBelt || asteroidData.length === 0) return;
  kuiperBelt.rotation.y += 0.0001 * timeScale;
}

// Trois vues : derrière le vaisseau, à bord, caméra libre
function getView() {
  if (cameraMode === "orbit") return "orbit";
  return cockpit?.enabled ? "cockpit" : "pilot";
}

function cycleView() {
  const views = ["pilot", "cockpit", "orbit"];
  setCameraMode(views[(views.indexOf(getView()) + 1) % views.length]);
}

function setCameraMode(view) {
  // Le cockpit reste du pilotage : seule la façon de regarder change
  const mode = view === "orbit" ? "orbit" : "pilot";
  document.body.dataset.camera = mode;
  cameraMode = mode;
  const shipHud = document.getElementById("ship-hud");
  const controlsBar = document.getElementById("flight-controls-bar");
  const modeBtn = document.getElementById("btn-camera-mode");

  if (mode === "pilot") {
    controls.enabled = false;
    renderer.domElement.classList.add("pilot-cursor");
    if (shipHud) shipHud.classList.remove("hidden");
    if (controlsBar) controlsBar.classList.remove("hidden");
    if (modeBtn) {
      modeBtn.classList.add("pilot-active");
      modeBtn.innerHTML = view === "cockpit" ? t("MODE <br>COCKPIT", "COCKPIT <br>MODE") : t("MODE<br>PILOTAGE", "PILOT<br>MODE");
    }
    cockpit?.set(view === "cockpit");
    if (spaceship) spaceship.group.visible = true;
  } else {
    cockpit?.set(false);
    controls.enabled = true;
    renderer.domElement.classList.remove("pilot-cursor");
    if (shipHud) shipHud.classList.add("hidden");
    if (controlsBar) controlsBar.classList.add("hidden");
    if (modeBtn) {
      modeBtn.classList.remove("pilot-active");
      modeBtn.innerHTML = t("MODE<br>ORBITE", "ORBIT<br>MODE");
    }
    if (focusedPlanet) {
      controls.target.copy(focusedPlanet.mesh.position);
    } else if (activeTarget && activeTarget.object3D) {
      controls.target.copy(activeTarget.object3D.position);
    } else {
      controls.target.set(0, 0, 0);
    }
    controls.update();
  }
}

function setupPilotMouseLook(canvas) {
  canvas.addEventListener("pointerdown", (e) => {
    if (cameraMode !== "pilot") return;
    if (nasaGallery && nasaGallery.isOpen) return;
    isDraggingLook = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  });

  window.addEventListener("pointermove", (e) => {
    if (!isDraggingLook || cameraMode !== "pilot") return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (spaceship) {
      spaceship.cancelWarp();
      spaceship.addLookDelta(dx, dy);
    }
  });

  window.addEventListener("pointerup", () => {
    isDraggingLook = false;
  });
}

function onGlobalKeydown(e) {
  if (wormhole?.active) return; // dans une autre galaxie, seul le pilotage répond
  if (
    e.target &&
    (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
  ) {
    return;
  }
  // Pendant une scène (trou noir, mini-jeu), le clavier ne change rien d'autre
  if (document.body.classList.contains("scripted")) return;

  // Sans menus, Échap les ramène et Entrée n'ouvre rien d'invisible
  if (document.body.classList.contains("no-ui")) {
    if (e.code === "Escape") setViewMode(1);
    if (e.code === "Enter" || e.code === "Escape") return;
  }

  // Touche V : Pilotage, Cockpit, Orbite
  if (e.code === "KeyV" && !(nasaGallery && nasaGallery.isOpen)) {
    cycleView();
  }

  // Touche Entrée : ouvrir la galerie du POI proche
  if (
    e.code === "Enter" &&
    nearbyPoi &&
    !(nasaGallery && nasaGallery.isOpen)
  ) {
    openPoiGallery(nearbyPoi.data);
  }
}

function getSunlitApproachPoint(planetPos, distance) {
  // Approche en 3/4 éclairé par le Soleil (toujours spectaculaire à l'arrivée)
  const toSun = planetPos.clone().negate();
  if (toSun.lengthSq() < 1) {
    return planetPos.clone().add(new THREE.Vector3(0, distance * 0.25, distance));
  }
  toSun.normalize();
  const sideAxis = new THREE.Vector3(0, 1, 0);
  toSun.applyAxisAngle(sideAxis, 0.68); // ~39° sur le côté pour révéler le terminateur
  toSun.y = 0.22;
  toSun.normalize();
  return planetPos.clone().addScaledVector(toSun, distance);
}

function focusOnPlanet(planet) {
  focusedPlanet = planet;
  activeTarget = {
    name: bodyName(planet.data.name),
    object3D: planet.mesh,
    color: "#00d2ff",
    data: planet.data,
    isPoi: false,
  };

  if (cameraMode === "pilot" && spaceship) {
    const stopDist =
      planet.data.name === "saturn"
        ? Math.max(190, planet.visualRadius * 8.5)
        : Math.max(95, planet.visualRadius * 6.5);
    const approachPos = getSunlitApproachPoint(planet.mesh.position, stopDist);
    spaceship.warpTo(approachPos, 0, () => {
      spaceship.lookAt(planet.mesh.position);
      updateInfoPanel(planet.data);
    }, {
      track: () => getSunlitApproachPoint(planet.mesh.position, stopDist),
      facing: () => planet.mesh.position,
    });
  } else {
    const zoomFactor = planet.data.name === "saturn" ? 14 : 9;
    const targetDistance = planet.visualRadius * zoomFactor;
    const camPos = getSunlitApproachPoint(planet.mesh.position, targetDistance);

    camera.position.copy(camPos);
    controls.target.copy(planet.mesh.position);
    controls.update();
    updateInfoPanel(planet.data);
  }
}

function travelToPoi(poi) {
  focusedPlanet = null;
  const panel = document.getElementById("planet-info-panel");
  if (panel) panel.classList.add("hidden");

  activeTarget = {
    name: poi.data.name,
    object3D: poi.mesh,
    color: poi.data.color,
    data: poi.data,
    isPoi: true,
    follow: poi.nearEarth,
  };

  highlightMenuButton("poi", poi.data.id);

  if (poi.nearEarth) {
    const view = () => getSunlitApproachPoint(poi.mesh.position, 160);
    if (cameraMode === "pilot" && spaceship) {
      spaceship.warpTo(view(), 0, () => {
        spaceship.lookAt(poi.mesh.position);
        showProximityPrompt(poi);
      }, { track: view, facing: () => poi.mesh.position });
    } else {
      camera.position.copy(view());
      controls.target.copy(poi.mesh.position);
      controls.update();
      openPoiGallery(poi.data);
    }
  } else if (cameraMode === "pilot" && spaceship) {
    poi.load();
    const stopDist =
      poi.data.category === "probe"
        ? 1000
        : poi.data.category === "observatory"
        ? 1500
        : Math.max(1500, poi.data.visualRadius * 3.1);
    spaceship.warpTo(poi.mesh.position, stopDist, () => {
      spaceship.lookAt(poi.mesh.position);
      showProximityPrompt(poi);
    });
  } else {
    const offset = new THREE.Vector3(0, poi.data.visualRadius * 0.4, poi.data.visualRadius * 2.2);
    camera.position.copy(poi.mesh.position).add(offset);
    controls.target.copy(poi.mesh.position);
    controls.update();
    openPoiGallery(poi.data);
  }
}

// Une planète d'un autre système : on arrive du côté éclairé par son étoile
function travelToExoplanet(system, body) {
  focusedPlanet = null;
  system.load();
  const name = `${system.data.name} ${body.data.letter}`;
  activeTarget = { name, object3D: body.mesh, color: system.data.color, data: { id: system.data.id }, isPoi: false, follow: true };
  highlightMenuButton("exo", `${system.data.id}:${body.data.letter}`);

  const where = () => body.mesh.getWorldPosition(new THREE.Vector3());
  const view = () => {
    const planet = where();
    const toStar = system.mesh.position.clone().sub(planet).normalize();
    toStar.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.68).y = 0.22;
    // Plus près d'une petite planète, plus loin d'une géante
    const distance = Math.max(40, body.mesh.geometry.parameters.radius * 6.3);
    return planet.addScaledVector(toStar.normalize(), distance);
  };
  const show = () => updateInfoPanel({
    name,
    info: {
      description: t(body.data.text.fr, body.data.text.en),
      temp_avg: t(body.data.temp.fr, body.data.temp.en),
      composition: body.data.gas ? t("Gaz", "Gas") : t("Roche", "Rock"),
    },
    rotationText: body.data.locked === false
      ? t("inconnue", "unknown")
      : t("sans doute une face toujours tournée vers l'étoile", "probably one side always facing its star"),
  });

  if (cameraMode === "pilot" && spaceship) {
    document.getElementById("planet-info-panel")?.classList.add("hidden");
    spaceship.warpTo(view(), 0, () => {
      spaceship.lookAt(where());
      show();
    }, { track: view, facing: where });
  } else {
    camera.position.copy(view());
    controls.target.copy(where());
    controls.update();
    show();
  }
}

// Ce qui bouge vite (L2, planètes d'un autre système) emmène le vaisseau avec lui
const followed = { object: null, last: new THREE.Vector3(), now: new THREE.Vector3() };
function followTarget() {
  // En orbite, c'est l'orbite qui place le vaisseau
  const object = activeTarget?.follow && !(orbit?.active && cameraMode === "pilot") ? activeTarget.object3D : null;
  if (!object) {
    followed.object = null;
    return;
  }
  object.getWorldPosition(followed.now);
  if (followed.object === object && spaceship && !spaceship.isWarping) {
    const delta = followed.now.clone().sub(followed.last);
    if (cameraMode === "orbit") {
      camera.position.add(delta);
      controls.target.add(delta);
    } else if (spaceship.group.position.distanceTo(followed.now) < 450) {
      spaceship.group.position.add(delta);
      camera.position.add(delta);
    }
  }
  followed.object = object;
  followed.last.copy(followed.now);
}

function openPoiGallery(destData) {
  if (nasaGallery && destData) {
    nasaGallery.open(destData);
  }
}

function openPlanetNasaGallery(planetData) {
  if (!nasaGallery || !planetData) return;
  const labelFr = bodyName(planetData.name);
  const pseudoDest = {
    id: `planet-${planetData.name}`,
    name: labelFr,
    subtitle: t("Observations spatiales NASA", "NASA space observations"),
    distanceLabel:
      planetData.distance_from_sun_km > 0
        ? `${(planetData.distance_from_sun_km / 149600000).toFixed(2)} ${t("UA du Soleil", "AU from the Sun")}`
        : t("Centre du système", "Centre of the system"),
    constellation: t("Système Solaire", "Solar System"),
    type: planetData.info?.composition || planetData.type,
    description: planetData.info?.description || "",
    highlights: [
      `${t("Température moyenne", "Average temperature")} : ${planetData.info?.temp_avg || "N/A"}`,
      `Rotation : ${Math.abs(planetData.rotation_period_hours)} ${t("heures", "hours")}`,
    ],
    telescopes: ["jwst", "hubble", "roman"],
    nasaQueries: {
      jwst: [`Webb ${planetData.name}`, `JWST ${planetData.name}`],
      hubble: [`Hubble ${planetData.name}`],
      roman: [`Roman ${planetData.name}`],
    },
  };
  nasaGallery.open(pseudoDest);
}

function resetView() {
  focusedPlanet = null;
  highlightMenuButton(null, null);

  const panel = document.getElementById("planet-info-panel");
  if (panel) panel.classList.add("hidden");

  if (cameraMode === "pilot" && spaceship) {
    spaceship.warpTo(new THREE.Vector3(1600, 1200, 10800), 10, () => {
      spaceship.lookAt(new THREE.Vector3(0, 0, 0));
    }, { facing: () => new THREE.Vector3(0, 0, 0) });
  } else {
    camera.position.set(0, 2600, 8200);
    controls.target.set(0, 0, 0);
    controls.update();
  }
}

// Deux volets dépliables : un seul ouvert à la fois
function addMenuSection(container, id, label, open) {
  const head = document.createElement("button");
  head.type = "button";
  head.className = "menu-fold";
  head.dataset.section = id;
  head.textContent = label;
  const group = document.createElement("div");
  group.className = "menu-group";
  group.id = `menu-${id}`;
  head.setAttribute("aria-controls", group.id);
  head.setAttribute("aria-expanded", String(open));
  group.hidden = !open;
  head.addEventListener("click", () => openMenuSection(group.hidden ? id : null));
  // Les deux en-têtes restent ensemble en haut, toujours visibles
  container.insertBefore(head, container.querySelector(".menu-group"));
  container.appendChild(group);
  return group;
}

function openMenuSection(id) {
  document.querySelectorAll(".menu-fold").forEach((head) => {
    const open = head.dataset.section === id;
    head.setAttribute("aria-expanded", String(open));
    document.getElementById(`menu-${head.dataset.section}`).hidden = !open;
  });
}

// Un système dans le volet « Systèmes » : un titre qui déplie ses planètes
function addSystem(container, label, open) {
  const head = document.createElement("button");
  head.type = "button";
  head.className = "system-fold";
  head.textContent = label;
  head.setAttribute("aria-expanded", String(open));
  const group = document.createElement("div");
  group.className = "system-group";
  group.hidden = !open;
  head.addEventListener("click", () => openSystem(group.hidden ? group : null));
  container.append(head, group);
  return group;
}

function openSystem(target) {
  document.querySelectorAll(".system-group").forEach((group) => {
    group.hidden = group !== target;
    group.previousElementSibling.setAttribute("aria-expanded", String(group === target));
  });
}

function highlightMenuButton(type, id) {
  document
    .querySelectorAll(".planet-btn, .poi-btn")
    .forEach((btn) => btn.classList.remove("active"));

  if (!type || !id) return;
  const selector = {
    planet: `.planet-btn[data-planet="${id}"]`,
    exo: `.exo-btn[data-exo="${id}"]`,
    poi: `.poi-btn[data-poi="${id}"]`,
  }[type];
  const el = document.querySelector(selector);
  if (!el) return;
  el.classList.add("active");
  setTimeout(() => el.scrollIntoView({ block: "nearest" }));
  const systemGroup = el.closest(".system-group");
  if (systemGroup) openSystem(systemGroup);
  const group = el.closest(".menu-group");
  if (group) openMenuSection(group.id.replace("menu-", ""));
}

function setupUI() {
  const menuContainer = document.getElementById("planet-menu");
  menuContainer.innerHTML = "";

  // Titre / Reset
  const brand = document.createElement("div");
  brand.className = "menu-brand";
  const logo = document.createElement("img");
  logo.src = "img/logo-small.webp";
  logo.alt = "";
  brand.append(logo, "SOLARSYS");
  brand.title = t("Retourner au Système Solaire", "Back to the Solar System");
  brand.addEventListener("click", resetView);
  menuContainer.appendChild(brand);

  // Bouton de vue : Pilotage, Cockpit, Orbite
  const modeBtn = document.createElement("button");
  modeBtn.id = "btn-camera-mode";
  modeBtn.type = "button";
  modeBtn.className = "mode-toggle-btn pilot-active";
  modeBtn.title = t("Changer de vue : vaisseau, cockpit, orbite (touche V)", "Change view: ship, cockpit, orbit (V key)");
  modeBtn.innerHTML = t("MODE<br>PILOTAGE", "PILOT<br>MODE");
  modeBtn.addEventListener("click", () => {
    cycleView();
  });
  menuContainer.appendChild(modeBtn);

  // --- VOLET SYSTÈME SOLAIRE ---
  const systemsGroup = addMenuSection(menuContainer, "solar", t("Systèmes", "Systems"), false);
  const solarGroup = addSystem(systemsGroup, t("Système solaire", "Solar system"), true);

  planetsList.forEach((name) => {
    const img = document.createElement("img");
    img.src = `img/btn/${name}.jpg`;
    img.className = "planet-btn";
    img.dataset.planet = name;
    img.alt = name;
    img.title = bodyName(name);

    img.addEventListener("click", () => {
      const isAlreadyActive = focusedPlanet && focusedPlanet.data.name === name;
      if (isAlreadyActive && cameraMode === "orbit") {
        resetView();
        return;
      }
      highlightMenuButton("planet", name);
      const foundPlanet = planetObjects.find((p) => p.data.name === name);
      if (foundPlanet) {
        focusOnPlanet(foundPlanet);
      }
    });

    solarGroup.appendChild(img);
  });

  // Les autres systèmes : une vue d'ensemble, puis leurs planètes
  (deepSpace?.poiObjects || []).filter((poi) => poi.bodies).forEach((poi) => {
    const group = addSystem(systemsGroup, poi.data.name, false);
    const overview = document.createElement("button");
    overview.type = "button";
    overview.className = "poi-btn";
    overview.dataset.poi = poi.data.id;
    overview.style.setProperty("--poi-color", poi.data.color || "#00d2ff");
    overview.innerHTML = `<span class="poi-btn-name">${t("Vue d'ensemble", "Overview")}</span>`;
    overview.addEventListener("click", () => travelToPoi(poi));
    group.appendChild(overview);
    poi.bodies.forEach((body) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "planet-btn exo-btn";
      btn.dataset.exo = `${poi.data.id}:${body.data.letter}`;
      btn.style.backgroundImage = `url(img/gen/${body.data.texture}.webp)`;
      btn.style.backgroundColor = body.data.color;
      btn.textContent = body.data.letter;
      btn.title = `${poi.data.name} ${body.data.letter}`;
      btn.addEventListener("click", () => travelToExoplanet(poi, body));
      group.appendChild(btn);
    });
  });

  // --- VOLET UNIVERS, rangé par catégories ---
  const universeGroup = addMenuSection(menuContainer, "universe", t("Univers", "Universe"), true);
  const categories = [
    [["observatory", "probe"], t("Sondes", "Probes")],
    [["nebula", "remnant"], t("Nébuleuses", "Nebulae")],
    [["core", "galaxy", "deepfield"], t("Galaxies", "Galaxies")],
    [["blackhole", "comet"], t("Curiosités", "Wonders")],
  ];

  categories.forEach(([kinds, label]) => {
    const pois = (deepSpace?.poiObjects || []).filter((p) => kinds.includes(p.data.category));
    if (!pois.length) return;
    const title = document.createElement("div");
    title.className = "menu-section-title";
    title.textContent = label;
    universeGroup.appendChild(title);
    pois.forEach((poi) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "poi-btn";
      btn.dataset.poi = poi.data.id;
      btn.style.setProperty("--poi-color", poi.data.color || "#00d2ff");
      btn.title = `${poi.data.name} (${poi.data.distanceLabel})`;

      const dotsHtml = (poi.data.telescopes || [])
        .map((tId) => {
          const meta = destinationsData.telescopes?.[tId];
          if (!meta) return "";
          return `<span class="tel-dot" style="background:${meta.color}" title="${meta.name}"></span>`;
        })
        .join("");

      btn.innerHTML = `
        <span class="poi-btn-name">${poi.data.name}</span>
        <span class="poi-btn-dots">${dotsHtml}</span>
      `;
      btn.addEventListener("click", () => travelToPoi(poi));
      universeGroup.appendChild(btn);
    });
  });

  // --- BOUTON D'AFFICHAGE (hors du menu : il reste quand tout le reste disparaît) ---
  const viewBtn = document.createElement("button");
  viewBtn.id = "btn-view";
  viewBtn.type = "button";
  viewBtn.title = t("Changer l'affichage : noms, orbites, menus", "Change the display: names, orbits, menus");
  viewBtn.addEventListener("click", () => setViewMode((viewMode + 1) % VIEW_MODES.length));
  document.getElementById("world").appendChild(viewBtn);

  // --- PANNEAU PLANÈTE ---
  const closePlanetBtn = document.getElementById("close-planet-panel");
  if (closePlanetBtn) {
    closePlanetBtn.addEventListener("click", () => {
      document.getElementById("planet-info-panel").classList.add("hidden");
    });
  }
  const planetNasaBtn = document.getElementById("btn-planet-nasa");
  if (planetNasaBtn) {
    planetNasaBtn.addEventListener("click", () => {
      if (focusedPlanet) openPlanetNasaGallery(focusedPlanet.data);
    });
  }

  // --- BOUTON PROXIMITÉ POI ---
  const openPoiBtn = document.getElementById("btn-open-poi");
  if (openPoiBtn) {
    openPoiBtn.addEventListener("click", () => {
      if (nearbyPoi) openPoiGallery(nearbyPoi.data);
    });
  }

  // --- TOGGLE AIDE COMMANDES ---
  const helpBtn = document.getElementById("btn-toggle-help");
  const helpList = document.getElementById("flight-controls-list");
  if (helpBtn && helpList) {
    helpBtn.addEventListener("click", () => {
      helpList.classList.toggle("hidden");
    });
  }

  // --- CRÉDITS ---
  const btnCredits = document.getElementById("btn-credits");
  const modal = document.getElementById("credits-modal");
  const btnClose = document.getElementById("close-credits");

  if (btnCredits && modal) {
    btnCredits.addEventListener("click", () => modal.classList.remove("hidden"));
  }
  if (btnClose && modal) {
    btnClose.addEventListener("click", () => modal.classList.add("hidden"));
  }
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("hidden");
    });
  }

  // --- PAUSE ---
  const btnPause = document.getElementById("btn-pause");
  if (btnPause) {
    btnPause.addEventListener("click", () => {
      isPaused = !isPaused;
      if (isPaused) {
        btnPause.textContent = t("LECTURE ▶", "PLAY ▶");
        btnPause.style.color = "#ffaa00";
        btnPause.style.borderColor = "#ffaa00";
      } else {
        btnPause.textContent = "PAUSE ⏸";
        btnPause.style.color = "#00d2ff";
        btnPause.style.borderColor = "rgba(0, 210, 255, 0.35)";
      }
    });
  }

  // --- SLIDER VITESSE TEMPS ---
  const speedSlider = document.getElementById("speed-slider");
  const speedValue = document.getElementById("speed-value");
  if (speedSlider && speedValue) {
    speedSlider.addEventListener("input", (e) => {
      timeScale = parseFloat(e.target.value);
      speedValue.textContent = timeScale.toFixed(1);
    });
  }
}

function setViewMode(index) {
  viewMode = index;
  const mode = VIEW_MODES[index];
  showLabels = mode.labels;
  document.querySelectorAll(".planet-label").forEach((lbl) => lbl.classList.toggle("visible", mode.labels));
  planetObjects.forEach((p) => p.toggleOrbit(mode.orbits));
  document.body.classList.toggle("no-labels", !mode.labels);
  const button = document.getElementById("btn-view");
  if (button) button.textContent = `👁 ${mode.name}`;
  if (document.body.classList.toggle("no-ui", !!mode.bare) !== wasBare) {
    wasBare = !!mode.bare;
    onWindowResize(); // le menu disparaît ou revient
  }
}

function showSectorToast(sectorName) {
  const toast = document.getElementById("sector-toast");
  if (!toast) return;
  toast.textContent = `TRANSITION · ${sectorName}`;
  toast.classList.remove("hidden");
  // Redémarre l'animation CSS
  void toast.offsetWidth;
  toast.style.animation = "none";
  void toast.offsetWidth;
  toast.style.animation = "";

  if (sectorToastTimer) clearTimeout(sectorToastTimer);
  sectorToastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3500);
}

function showProximityPrompt(poi) {
  const prompt = document.getElementById("proximity-prompt");
  const nameEl = document.getElementById("prox-name");
  const kickerEl = document.getElementById("prox-kicker");
  const badgesEl = document.getElementById("prox-badges");
  if (!prompt || !poi) return;

  kickerEl.textContent = `${poi.data.type.toUpperCase()} · ${poi.data.distanceLabel}`;
  nameEl.textContent = poi.data.name;
  badgesEl.innerHTML = (poi.data.telescopes || [])
    .map((tId) => {
      const meta = destinationsData.telescopes?.[tId];
      if (!meta) return "";
      return `<span class="tel-badge" style="background:${meta.color}">${meta.shortName}</span>`;
    })
    .join("");

  prompt.classList.remove("hidden");
}

function updateShipHudAndProximity() {
  if (!spaceship || !deepSpace) return;

  // 1. Secteur + toast de sortie du système solaire
  const sector = deepSpace.getSectorName(spaceship.group.position);
  if (sector !== currentSector) {
    currentSector = sector;
    showSectorToast(sector);
  }
  const sectorEl = document.getElementById("hud-sector-value");
  if (sectorEl) sectorEl.textContent = sector;

  // 2. Vitesse
  const speedEl = document.getElementById("hud-speed-value");
  if (speedEl) speedEl.textContent = spaceship.getFormattedSpeed();

  // 3. Proximité des points d'intérêt
  let closestPoi = null;
  let closestDist = Infinity;

  deepSpace.poiObjects.forEach((poi) => {
    const d = spaceship.group.position.distanceTo(poi.mesh.position);
    if (d < closestDist) {
      closestDist = d;
      closestPoi = poi;
    }
  });

  const prompt = document.getElementById("proximity-prompt");
  if (closestPoi && closestDist <= closestPoi.interactionRadius) {
    if (nearbyPoi !== closestPoi) {
      nearbyPoi = closestPoi;
      showProximityPrompt(closestPoi);
    }
  } else {
    nearbyPoi = null;
    if (prompt) prompt.classList.add("hidden");
  }

  // 4. Distance vers la cible sélectionnée & balise 2D
  const targetEl = document.getElementById("hud-target-value");
  const wp = document.getElementById("waypoint-marker");

  if (activeTarget && activeTarget.object3D) {
    const targetWorldPos = new THREE.Vector3();
    activeTarget.object3D.getWorldPosition(targetWorldPos);
    const dist = spaceship.group.position.distanceTo(targetWorldPos);

    if (targetEl) {
      targetEl.textContent = `${activeTarget.name} · ${formatDistance(dist)}`;
    }

    if (wp && cameraMode === "pilot" && !(nasaGallery && nasaGallery.isOpen)) {
      const container = document.getElementById("world");
      const w = container.clientWidth;
      const h = container.clientHeight;
      const proj = targetWorldPos.clone().project(camera);

      // Si derrière la caméra, inverse la direction pour guider le pilote
      let x = proj.x;
      let y = proj.y;
      const behind = proj.z > 1;
      if (behind) {
        x = -x;
        y = -y;
      }

      const margin = 52;
      let sx = (x * 0.5 + 0.5) * w;
      let sy = (y * -0.5 + 0.5) * h;

      const offscreen =
        behind || sx < margin || sx > w - margin || sy < margin + 45 || sy > h - margin;

      if (offscreen) {
        const cx = w / 2;
        const cy = h / 2;
        const angle = Math.atan2(sy - cy, sx - cx);
        const rx = w / 2 - margin;
        const ry = h / 2 - margin - 20;
        sx = cx + Math.cos(angle) * Math.min(rx, Math.abs(rx / Math.max(0.001, Math.abs(Math.cos(angle)))));
        sy = cy + Math.sin(angle) * Math.min(ry, Math.abs(ry / Math.max(0.001, Math.abs(Math.sin(angle)))));
        sx = THREE.MathUtils.clamp(sx, margin, w - margin);
        sy = THREE.MathUtils.clamp(sy, margin + 48, h - margin);
        const arrowEl = wp.querySelector(".wp-arrow");
        if (arrowEl) {
          arrowEl.style.transform = `rotate(${angle + Math.PI / 2}rad)`;
        }
      } else {
        const arrowEl = wp.querySelector(".wp-arrow");
        if (arrowEl) arrowEl.style.transform = "rotate(180deg)";
      }

      wp.style.color = activeTarget.color || "#f5b041";
      wp.style.left = `${sx}px`;
      wp.style.top = `${sy}px`;
      document.getElementById("wp-label").textContent = activeTarget.name;
      document.getElementById("wp-dist").textContent = formatDistance(dist);
      wp.classList.remove("hidden");
    } else if (wp) {
      wp.classList.add("hidden");
    }
  } else {
    if (targetEl) targetEl.textContent = "—";
    if (wp) wp.classList.add("hidden");
  }
}

function formatDistance(units) {
  if (units < 1000) return `${Math.round(units)} u`;
  if (units < 20000) return `${(units / 1000).toFixed(1)} ku`;
  return `${Math.round(units / 1000)} ku`;
}

function onWindowResize() {
  const container = document.getElementById("world");
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
  if (composer) composer.setSize(container.clientWidth, container.clientHeight);
  if (bloomPass) {
    bloomPass.setSize(container.clientWidth, container.clientHeight);
  }
  if (launchSequence) {
    launchSequence.resize(container.clientWidth, container.clientHeight);
  }
}

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (launchSequence && launchSequence.isActive) {
    launchSequence.update(dt);
    return;
  }

  cockpit?.update();

  // De l'autre côté du trou de ver, le système solaire attend
  if (wormhole?.active) {
    atmosphere.reset();
    wormhole.update(dt);
    return;
  }

  // Échelle réelle : seuls le Soleil, les planètes et leurs lunes sont dessinés
  if (realScale?.active) {
    atmosphere.reset();
    if (!isPaused) planetObjects.forEach((p) => p.update(timeScale, dt));
    realScale.update(dt);
    composer.render();
    return;
  }

  // --- MOUVEMENT DU SYSTÈME SOLAIRE ---
  if (!isPaused) {
    const daysPassed = (daysIncrement || 0) * timeScale;
    simDate.setTime(simDate.getTime() + daysPassed * 86400000);
    updateDateDisplay();

    if (sun) sun.rotation.y += 0.001 * timeScale;
    animateAsteroids();

    let oldFocusPos = new THREE.Vector3();
    if (focusedPlanet) {
      oldFocusPos.copy(focusedPlanet.mesh.position);
    }

    planetObjects.forEach((p) => p.update(timeScale, dt));

    if (focusedPlanet && cameraMode === "orbit") {
      const delta = new THREE.Vector3().subVectors(
        focusedPlanet.mesh.position,
        oldFocusPos
      );
      camera.position.add(delta);
    }
  } else {
    // Anime quand même le plasma solaire en mode pause
    planetObjects.forEach((p) => {
      if (p.sunMaterial || p.coronaMaterial) p.update(0, dt);
    });
  }

  planetObjects.forEach((p) => p.requestDetail(camera.position));

  // --- VAISSEAU & ESPACE PROFOND ---
  const modalOpen = nasaGallery && nasaGallery.isOpen;
  if (spaceship) {
    if (asteroidRush?.active || blackHole?.active) orbit.stop();
    if (asteroidRush?.active) asteroidRush.update(dt);
    else if (blackHole?.active) blackHole.update(dt);
    else {
      spaceship.update(dt, cameraMode === "pilot" && !modalOpen);
      orbit.step(dt, planetObjects.find((p) => p.data.name === "earth"), camera);
      if (cameraMode === "pilot") {
        spaceship.updateChaseCamera(camera, dt);
      }
      blackHole?.watch();
      wormhole?.watch();
    }
    const flash = hyperspace.update(dt, spaceship, camera, cameraMode === "pilot");
    if (bloomPass) bloomPass.strength = 0.42 + flash * 0.7;
  }

  if (deepSpace) {
    deepSpace.update(dt, spaceship, camera);
    followTarget();
  }

  // Brouillard et secousses (pas pendant les scènes scriptées)
  if (asteroidRush?.active || blackHole?.active) atmosphere.reset();
  else if (spaceship && deepSpace) {
    atmosphere.update(dt, { camera, ship: spaceship, pois: deepSpace.poiObjects, planets: planetObjects, piloting: cameraMode === "pilot", aboard: document.body.classList.contains("cockpit") });
  }

  updateShipHudAndProximity();
  updateLabelsPosition();
  lostCow?.update(dt);
  ages?.update();

  if (spaceship) {
    launchAudio.updateFlight({
      speed: spaceship.speed / spaceship.baseMaxSpeed,
      throttle: spaceship.throttle,
      braking: spaceship.isBraking,
      warp: spaceship.isWarping ? spaceship.warpPhase : null,
      warpT: spaceship.warpPhaseT,
      boosting: spaceship.isBoosting,
      near: nearbyPoi,
      turbulence: cameraMode === "pilot" ? atmosphere.level : 0,
      alarm: atmosphere.alarm,
      presence: modalOpen ? 0.35 : cameraMode === "pilot" ? 1 : 0.5,
    });
  }

  if (cameraMode === "orbit") {
    if (focusedPlanet) {
      controls.target.copy(focusedPlanet.mesh.position);
    }
    controls.update();
  }

  if (composer) composer.render();
  else renderer.render(scene, camera);
}

function updateDateDisplay() {
  if (dateDisplay) {
    dateDisplay.textContent = simDate.toLocaleDateString(LOCALE);
  }
}

function updateInfoPanel(planetData) {
  const panel = document.getElementById("planet-info-panel");
  const nameEl = document.getElementById("info-name");
  const imgEl = document.getElementById("info-img");
  const descEl = document.getElementById("info-desc");
  const tempEl = document.getElementById("info-temp");
  const typeEl = document.getElementById("info-type");
  const rotEl = document.getElementById("info-rotation");

  nameEl.textContent = bodyName(planetData.name);
  // La lettre d'une exoplanète reste en minuscule
  nameEl.style.textTransform = planetData.rotationText ? "none" : "";

  if (planetData.info) {
    descEl.textContent = planetData.info.description;
    tempEl.textContent = planetData.info.temp_avg;
    typeEl.textContent = planetData.info.composition;
    // Sur téléphone, une version allégée de la photo suffit
    // Toutes les archives NASA n'ont pas de version allégée : on retombe alors sur l'originale
    const full = planetData.info.image;
    if (full) {
      imgEl.onerror = () => { imgEl.onerror = null; imgEl.src = full; };
      imgEl.src = window.innerWidth <= 820 ? full.replace("~orig.", "~medium.") : full;
    }
    imgEl.style.display = full ? "block" : "none";
  } else {
    descEl.textContent = t("Données en cours de chargement...", "Data loading...");
    imgEl.style.display = "none";
    tempEl.textContent = "N/A";
    typeEl.textContent = "N/A";
  }

  rotEl.textContent = planetData.rotationText || Math.abs(planetData.rotation_period_hours) + t(" heures", " hours");
  // Pas de galerie NASA pour les mondes qu'aucun télescope ne photographie
  document.getElementById("btn-planet-nasa").hidden = !planetData.info?.image;
  panel.classList.remove("hidden");
}

init();
