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
import { setupPoche } from "./Poche.js";
import { setupRadio } from "./Radio.js";
import { setupMarguerite } from "./Marguerite.js";
import { setupPostcard } from "./Postcard.js";
import { setupCarnet, stamp } from "./Carnet.js";
import { setupRealScale } from "./RealScale.js";
import { setupAges } from "./Ages.js";
import { setupBlackHole } from "./BlackHole.js";
import { setupWormhole } from "./Wormhole.js";
import { setupAsteroidRush } from "./AsteroidRush.js";
import { Atmosphere } from "./Atmosphere.js";
import { Hyperspace } from "./Hyperspace.js";
import { LaunchAudio } from "./LaunchAudio.js";
import { loadWithFallback, preload, skip, later } from "./TextureLibrary.js";
import { t, LOCALE, bodyName, loadTranslations } from "./i18n.js";
import { setupShare } from "./Share.js";
import { setupSettings, settings, save } from "./Settings.js";
import { setupOffline, announceSeen } from "./HorsLigne.js";
import { pause, firstPaint, warmUp } from "./Souffle.js";
import { prepareCows } from "./Cow.js";
import { createQuality } from "./Qualite.js";
import { createGamepad } from "./Gamepad.js";
import { setupTour } from "./Tour.js";
import { setupCourse } from "./Course.js";
import { setupVoyage } from "./Voyage.js";
import { setupRingFlight } from "./VolAnneaux.js";
import { createBelt } from "./Kuiper.js";
import { UA, directionCeleste, enUnites, kmParUnite, chezEtoile, etoileDe, distanceKm, formatKm, formatVitesse } from "./Echelle.js";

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
let timeScale = 1.0; // heures simulées par seconde réelle
let simDate = new Date();
const dateDisplay = document.getElementById("date-display");

const view = { width: 1, height: 1 }; // taille de l'affichage, relue seulement quand elle change
let renderer, composer, bloomPass, scene, camera, controls, sun;
let planetObjects = [];
let focusedPlanet = null;
let starfield;
let kuiperBelt;
let mainAsteroidBelt;

// Nouveaux systèmes : Vaisseau + Espace Profond + Galerie NASA
let spaceship = null;
let cockpit = null;
let deepSpace = null;
let skyDome = null;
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
let gamepad = null;
let quality = null;
let quietUntil = Infinity; // le chargement ralentit tout : la fluidité ne se mesure qu'après
let tour = null;
let course = null;
let voyage = null;
let ringFlight = null;
let survol = null; // survol de Mars, chargé à la demande (js/SurvolMars.js)
let survolButton = null;
let destinationsData = { telescopes: {}, destinations: [] };

let cameraMode = "pilot"; // "pilot" (vaisseau) | "orbit" (caméra libre SolarSys)
let activeTarget = null; // { name, object3D, color, data, isPoi }
let nearbyPoi = null;
let poche = null; // interface de poche
let lastInfo = null; // dernière fiche montrée, et la cible du moment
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

// Tailles et distances à la même échelle, sans exagération (voir Echelle.js)
const SCALING_SYSTEM = { radius: enUnites, distance: enUnites };

// Arrivée directe dans le simulateur, sans le décollage : ?skip=1, ?goto=saturn ou ?galaxy=dune
const ARRIVAL = new URLSearchParams(window.location.search);
const DIRECT = ["skip", "goto", "galaxy", "voyage", "survol"].some((key) => ARRIVAL.has(key));

// Ce qu'on voit au sol, attendu avant de remplacer l'image d'accueil par la vraie scène
const LAUNCH_DECOR = ["horizon", "trees-atlas", "pad-concrete", "colombage", "terrain", "grass", "cloud-1", "cloud-2", "cloud-3", "cloud-4"];
const LAUNCH_SHIP = ["hull", "hull-bump", "hull-rough", "heatshield", "heatshield-bump", "stone", "stone-bump"];

async function init() {
  await firstPaint();
  const container = document.getElementById("world");

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch (error) {
    window.boot?.fail(); // l'accueil et ses liens restent utilisables
    throw error;
  }
  renderer.setSize(container.clientWidth, container.clientHeight);
  quality = createQuality((ratio) => {
    renderer.setPixelRatio(ratio);
    composer?.setPixelRatio(ratio);
    if (composer) onWindowResize();
  });
  quality.start();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;
  container.appendChild(renderer.domElement);

  await pause();
  scene = new THREE.Scene();

  // Le plan lointain est presque à l'infini : de la Terre, on doit voir jusqu'aux étoiles
  camera = new THREE.PerspectiveCamera(
    48,
    container.clientWidth / container.clientHeight,
    0.5,
    1e11
  );
  camera.position.set(2.2e6, 1.2e7, 3.4e7);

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
  const outputPass = new OutputPass();
  composer.addPass(outputPass);
  // Un reflet exactement face au Soleil dépasse ce que l'image peut coder ; sans plafond,
  // un seul pixel infini se propage dans le halo et noircit tout l'écran
  const cap = (material) => {
    material.fragmentShader = material.fragmentShader.replace(/texture2D\( tDiffuse, vUv \)/, "min( texture2D( tDiffuse, vUv ), vec4( 30.0 ) )");
    material.needsUpdate = true;
  };
  cap(bloomPass.materialHighPassFilter);
  cap(outputPass.material);
  atmosphere = new Atmosphere(scene, composer, { mobile: window.matchMedia("(pointer: coarse)").matches });

  // Lumière stellaire ambiante + hémisphérique pour que chaque texture reste riche et lisible
  const ambientLight = new THREE.AmbientLight(0x9fb4d6, 0.85);
  scene.add(ambientLight);
  const hemiLight = new THREE.HemisphereLight(0xdcebff, 0x2c3e55, 0.55);
  scene.add(hemiLight);

  await pause();
  createStarfield();
  createMainAsteroidBelt();
  createKuiperBelt();

  // Vaisseau spatial pilotable + traînée ionique en espace monde
  spaceship = new Spaceship(renderer);
  spaceship.attachToScene(scene);
  hyperspace = new Hyperspace(scene);
  orbit = createOrbit(spaceship);
  gamepad = createGamepad(spaceship, padActions());

  await prepareCows(DIRECT ? [0] : undefined);
  // Audio procédural & séquence de décollage vertical depuis la Normandie vers l'espace
  if (DIRECT) skip([...LAUNCH_DECOR, "stone", "stone-bump", "orbit-view"]);
  launchAudio = new LaunchAudio();
  launchSequence = new LaunchSequence(renderer, spaceship, onLaunchComplete, launchAudio);
  setupSoundButtons();
  setupMobile(spaceship);

  // Contrôles Orbite (actifs en mode "orbit")
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxDistance = 6e9;
  controls.enabled = false;

  // Événements souris pour orienter le vaisseau en mode pilotage
  setupPilotMouseLook(renderer.domElement);

  // D'abord le décor du départ, derrière l'image d'accueil ; ensuite seulement
  // les planètes et l'espace profond, pendant que le visiteur découvre la Normandie
  // Arrivée directe : pas de Normandie à préparer, le voile reste jusqu'à destination
  const decor = DIRECT ? Promise.resolve() : preload(
    [...LAUNCH_DECOR, ...LAUNCH_SHIP],
    (p) => window.boot?.progress(p)
  );
  const patience = new Promise((resolve) => setTimeout(resolve, 9000)); // réseau très lent
  const ready = Promise.race([decor, patience]).then(async () => {
    if (DIRECT) return;
    await pause(); // le temps que chaque image rejoigne son matériau
    await warmUp(renderer, launchSequence.scene, launchSequence.camera);
    launchSequence.prepared = true;
  }).then(
    // deux images dessinées avant de prendre le relais de l'image d'accueil
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  ready.then(() => {
    quietUntil = performance.now() + 4000;
    if (DIRECT) return;
    window.boot?.done();
    launchSequence.takeOver(window.boot?.choice);
  });

  ready.then(() => Promise.all([loadPlanets(), loadDestinations()])).then(() => {
    loadAhead();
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
    setupShare(getExploreContext());
    course = setupCourse({ ship: spaceship, find: destinationOf, begin: beginCourse });
    ringFlight = setupRingFlight({ planet: planetObjects.find((p) => p.data.name === "saturn"), ship: spaceship, camera });
    setupSurvolButton();
    voyage = setupVoyage({
      scene,
      camera,
      ship: spaceship,
      planets: () => planetObjects,
      distractions: () => [deepSpace.heliopauseGroup, ...deepSpace.poiObjects.map((p) => p.mesh)],
      sound: {
        audible: () => !launchAudio.muted,
        unlock: () => { if (!launchAudio.muted) launchAudio.unlock(); },
        duck: (on) => launchAudio.ship?.duck(on),
      },
      onFinish: (id) => stamp(`voyage-${id}`),
      prepare: () => {
        setCameraMode("pilot");
        orbit.stop();
        spaceship.course?.release();
        spaceship.velocity.set(0, 0, 0);
        neighbour.last.clear();
        focusedPlanet = null;
        atmosphere.reset();
        document.body.classList.add("voyage");
        onWindowResize(); // le menu s'efface : l'image prend toute la largeur
      },
      restore: (from, to) => {
        document.body.classList.remove("voyage");
        onWindowResize();
        spaceship.group.position.copy(from);
        spaceship.lookAt(to);
        spaceship._camShipPos = null;
        spaceship.snapCamera = true;
        neighbour.last.clear();
      },
    });
    tour = setupTour({
      cockpit,
      prepare: () => {
        if (getView() !== "pilot") setCameraMode("pilot");
        if (VIEW_MODES[viewMode].bare) setViewMode(1);
        document.getElementById("planet-info-panel")?.classList.add("hidden");
      },
    });
    setupSettings({ quality, gamepadName: () => gamepad.name(), startTour: () => tour.start() });
    document.getElementById("explore-bar").appendChild(document.getElementById("btn-tour"));
    poche = setupPoche({
      voyage,
      ship: spaceship,
      // Un appui sur la pastille du lieu : sa carte revient
      reopen: () => {
        if (spaceship.isWarping) return;
        if (lastInfo && lastInfo.target === activeTarget) updateInfoPanel(lastInfo.data);
        else if (nearbyPoi) showProximityPrompt(nearbyPoi);
      },
    });
    onWindowResize(); // le menu a quitté le bord de l'écran
    if (DIRECT) {
      window.boot?.progress(0.8);
      applyArrival();
      if (ARRIVAL.has("voyage")) voyage.offer(ARRIVAL.get("voyage"));
      if (ARRIVAL.has("survol")) flyOverMars(ARRIVAL.get("survol") || undefined);
      setTimeout(() => window.boot?.done(), 700); // le temps que les textures d'arrivée se posent
    }
  });

  window.addEventListener("resize", onWindowResize);
  window.addEventListener("keydown", onGlobalKeydown);
  updateDateDisplay();

  document.body.classList.add("launching");
  onWindowResize();
  launchSequence.start();
  if (DIRECT) launchSequence.finish();
  animate();
}

// Pendant que le visiteur regarde la fusée ou la Terre, on prépare la suite dans l'ordre où
// il la verra : fin de la montée, Terre et Lune en 4K, puis une carte légère par planète.
// Lunes, anneaux et autres cartes 4K attendent qu'on vise la planète (Planet.requestDetail).
function loadAhead() {
  setupOffline();
  if (!DIRECT) later(() => launchSequence.prepareAscent());
  const goto = ARRIVAL.get("goto");
  if (!goto || goto === "earth") later(() => planetObjects.find((p) => p.data.name === "earth").loadAll());
  planetObjects.forEach((p) => p.loadMap && later(p.loadMap));
  // Les effets de l'espace, prêts avant l'arrivée en orbite
  if (!DIRECT) later(() => warmUp(renderer, scene, camera, composer.renderTarget1));
  later(announceSeen);
}

/** Survol de Mars : `id` d'un site ou d'un robot (voir js/SurvolMars.js et js/RobotsMars.js). */
async function flyOverMars(id) {
  if (survol?.active || document.body.classList.contains("scripted")) return;
  if (cameraMode !== "pilot") setCameraMode("pilot");
  document.getElementById("planet-info-panel").classList.add("hidden");
  orbit.stop();
  survolButton.disabled = true;
  try {
    if (!survol) {
      const { creerSurvol } = await import("./SurvolMars.js");
      survol = creerSurvol(getExploreContext(), {
        onLeave: () => {
          quietUntil = performance.now() + 3000;
          const mars = planetObjects.find((p) => p.data.name === "mars");
          // On ressort toujours devant Mars, même arrivé par un lien direct (le vaisseau attendait près de la Terre).
          // Sans saut : un doigt qui glisse pendant la charge l'annulerait
          orbit.stop();
          neighbour.last.clear();
          if (spaceship.group.position.distanceTo(mars.mesh.position) > mars.visualRadius * 30) {
            spaceship.group.position.copy(getSunlitApproachPoint(mars.mesh.position, mars.visualRadius * 5));
            spaceship.lookAt(mars.mesh.position);
            spaceship._camShipPos = null;
            spaceship.snapCamera = true;
          }
          focusedPlanet = mars;
          activeTarget = { name: bodyName("mars"), object3D: mars.mesh, color: "#00d2ff", data: mars.data, isPoi: false };
          highlightMenuButton("planet", "mars");
        },
      });
    }
    quietUntil = performance.now() + 20000;
    survol.entrer(id);
  } finally {
    survolButton.disabled = false;
  }
}

function setupSurvolButton() {
  survolButton = document.createElement("button");
  survolButton.type = "button";
  survolButton.id = "btn-survol-near";
  survolButton.className = "context-action hidden";
  survolButton.textContent = t("🚀 Survoler Mars", "🚀 Fly over Mars");
  document.getElementById("world").append(survolButton);
  survolButton.addEventListener("click", () => flyOverMars());
  document.getElementById("btn-survol").addEventListener("click", () => flyOverMars());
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
    target: () => activeTarget,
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

// Lien partagé : ?goto=<destination|planète> y place le vaisseau ; ?skip=1 seul, en orbite terrestre
function applyArrival() {
  const params = ARRIVAL;
  if (params.get("view") === "cockpit") setCameraMode("cockpit");
  if (params.has("galaxy")) wormhole.cross(params.get("galaxy"));
  const goto = params.get("goto");
  if (!goto) return;
  orbit.stop(); // sinon l'orbite terrestre reprendrait aussitôt le vaisseau
  // &goto=trappist-1:e vise une planète d'un autre système
  const [systemId, letter] = goto.split(":");
  const system = deepSpace?.poiObjects.find((p) => p.data.id === systemId);
  const body = system?.bodies?.find((b) => b.key === letter);
  if (body) {
    travelToExoplanet(system, body);
    spaceship.warpDuration = 0.001;
    return;
  }
  const poi = deepSpace?.poiObjects.find((p) => p.data.id === goto);
  const planet = planetObjects.find((p) => p.data.name === goto);
  if (poi) travelToPoi(poi);
  else if (planet) {
    highlightMenuButton("planet", goto);
    focusOnPlanet(planet);
  }
  if (spaceship.isWarping) spaceship.warpDuration = 0.001;
}

// Trois modes, l'un après l'autre : son actif, sans musique, coupé
function setupSoundButtons() {
  const btns = [
    document.getElementById("btn-launch-sound"),
    document.getElementById("btn-sound-toggle"),
  ].filter(Boolean);
  const labels = {
    on: t("SON : ACTIF", "SOUND: ON"),
    nomusic: t("SON : SANS MUSIQUE", "SOUND: NO MUSIC"),
    off: t("SON : COUPÉ", "SOUND: OFF"),
  };
  const mode = () => (!launchAudio.unlocked || launchAudio.muted ? "off" : launchAudio.noMusic ? "nomusic" : "on");

  const refresh = (current) => {
    btns.forEach((btn) => {
      btn.textContent = labels[current];
      btn.classList.toggle("sound-on", current !== "off");
    });
  };

  btns.forEach((btn) => {
    // Le tout premier appui déverrouille l'audio : on retient l'état affiché avant lui
    let before = null;
    btn.addEventListener("pointerdown", () => { before = mode(); });
    btn.addEventListener("click", () => {
      const next = { off: "on", on: "nomusic", nomusic: "off" }[before ?? mode()];
      before = null;
      if (next !== "off") {
        settings.noMusic = next === "nomusic";
        save();
        launchAudio.setNoMusic(settings.noMusic);
      }
      launchAudio.setMuted(next === "off");
      refresh(next);
    });
  });

  launchAudio.setNoMusic(Boolean(settings.noMusic));
  launchAudio.onUnlock = () => refresh(mode());
  refresh("off");
}

function onLaunchComplete() {
  document.body.classList.remove("launching");
  onWindowResize();
  lastFrameTime = performance.now();
  setCameraMode("pilot");
  quietUntil = performance.now() + 5000;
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
      });
    });
}

function loadDestinations() {
  return Promise.all([fetch("data/destinations.json").then((res) => res.json()), loadTranslations()])
    .then(([data, en]) => {
      data.destinations.forEach((d) => Object.assign(d, en?.destinations?.[d.id]));
      Object.entries(data.telescopes).forEach(([id, tel]) => Object.assign(tel, en?.telescopes?.[id]));
      destinationsData = data;
      deepSpace = new DeepSpace(scene, data.destinations, skyDome);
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
  const geometry = new THREE.SphereGeometry(6e10, 64, 64);
  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    color: 0x000000,
    depthWrite: false,
  });
  starfield = new THREE.Mesh(geometry, material);
  starfield.name = "ciel";
  // La Voie lactée à sa vraie place : pôle nord galactique en haut de l'image, Sagittaire au centre
  const pole = directionCeleste(12.857, 27.13);
  const center = directionCeleste(17.761, -29.0).addScaledVector(pole, -directionCeleste(17.761, -29.0).dot(pole)).normalize();
  starfield.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(center, pole, center.clone().cross(pole)));
  scene.add(starfield);
  skyDome = starfield;
  loadWithFallback("skybox", "img/galaxy_starfield.png").then((result) => {
    if (!result) return;
    material.map = result.tex;
    material.color.setHex(result.old ? 0xc2d1e8 : 0xb8c0d0);
    material.needsUpdate = true;
  });
}

// Une ceinture : chaque point est un astéroïde. En vrai, des centaines de milliers de km les
// séparent ; de près il n'y a donc rien à voir, de loin on devine l'anneau.
function makeBelt(count, innerAu, outerAu, thickness, color, opacity) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    // Plus dense au milieu de la ceinture que sur ses bords
    const radius = (innerAu + ((Math.random() + Math.random()) / 2) * (outerAu - innerAu)) * UA;
    const height = (Math.random() + Math.random() - 1) * radius * thickness;
    positions.set([Math.cos(angle) * radius, height, Math.sin(angle) * radius], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const belt = new THREE.Points(geometry, new THREE.PointsMaterial({
    color, size: 1.4, sizeAttenuation: false, transparent: true, opacity, depthWrite: false,
  }));
  scene.add(belt);
  return belt;
}

function createMainAsteroidBelt() {
  mainAsteroidBelt = makeBelt(6000, 2.1, 3.4, 0.16, 0xcdbfa8, 0.4);
  mainAsteroidBelt.name = "astéroïdes";
}

function createKuiperBelt() {
  kuiperBelt = createBelt(window.matchMedia("(pointer: coarse)").matches ? 9000 : 22000);
  scene.add(kuiperBelt);
}

function createLabels() {
  const container = document.getElementById("world");

  // limit : au-delà de cette distance, le nom ne sert plus à rien (lunes, planètes d'une autre étoile)
  function addLabel(name, object3D, radiusOffset = 0, extraClass = "", limit = Infinity) {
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
      limit,
      width: div.textContent.length * 8 + 16,
    });
  }

  // Labels planètes et satellites
  planetObjects.forEach((p) => {
    if (!p || !p.data || !p.mesh) return;
    addLabel(p.data.name, p.mesh, p.visualRadius * 1.08);

    if (p.satellites && p.satellites.length > 0) {
      p.satellites.forEach((sat) => {
        if (sat && sat.data && sat.mesh) {
          addLabel(sat.data.name, sat.mesh, sat.radius * 1.2, "satellite-label", sat.distance * 14);
        }
      });
    }
  });

  // Label ceinture de Kuiper
  if (kuiperBelt) {
    const dummyLabelPoint = new THREE.Object3D();
    dummyLabelPoint.position.set(40 * UA, 0, 0);
    kuiperBelt.add(dummyLabelPoint);
    addLabel(t("Ceinture de Kuiper", "Kuiper Belt"), dummyLabelPoint, 0, "satellite-label");
  }

  // Labels des Points d'Intérêt de l'espace profond
  if (deepSpace) {
    deepSpace.poiObjects.forEach((poi) => {
      if (poi.local) {
        const { didymos, dimorphos } = poi.local.bodies;
        addLabel("Didymos", didymos, 128, "poi-label");
        addLabel("Dimorphos", dimorphos, 34, "satellite-label", poi.data.visualRadius * 12);
        return;
      }
      addLabel(
        poi.data.name,
        poi.mesh,
        poi.data.visualRadius * 1.1 + 180,
        "poi-label",
        // Les étoiles du volet « Étoiles » ne se nomment que chez elles : sinon le ciel serait couvert de noms
        poi.data.menu === "stars" ? poi.data.visualRadius * 40 : Infinity
      );
      poi.bodies?.filter((body) => !body.center).forEach((body) => addLabel(
        body.data.letter, body.mesh, body.radius * 1.2, "satellite-label", poi.data.visualRadius * 12
      ));
    });
  }
}

// Écrire dans la page, même la même valeur, oblige le navigateur à refaire sa mise en page
const write = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
const display = (el, value) => { if (el.style.display !== value) el.style.display = value; };

function updateLabelsPosition() {
  if (!showLabels) {
    labels.forEach((item) => display(item.element, "none"));
    return;
  }

  const tempV = new THREE.Vector3();
  const { width, height } = view;

  // Les noms qui se chevaucheraient s'effacent : les planètes passent en premier
  const placed = [];
  labels.forEach((item) => {
    item.mesh.updateWorldMatrix(true, false);
    item.mesh.getWorldPosition(tempV);
    if (tempV.distanceTo(camera.position) > item.limit) {
      display(item.element, "none");
      return;
    }
    tempV.y += item.offsetY;
    tempV.project(camera);

    // tempV.z entre -1 et 1 signifie devant la caméra
    if (tempV.z > -1 && tempV.z < 1) {
      const x = (tempV.x * 0.5 + 0.5) * width;
      const y = (tempV.y * -0.5 + 0.5) * height;
      const hidden = x < -80 || x > width + 80 || y < -20 || y > height + 20
        || placed.some((p) => Math.abs(p.x - x) < (p.width + item.width) / 2 && Math.abs(p.y - y) < 17);
      display(item.element, hidden ? "none" : "block");
      if (hidden) return;
      placed.push({ x, y, width: item.width });
      item.element.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
    } else {
      display(item.element, "none");
    }
  });
}

// Une heure simulée fait avancer les astres, et la date, d'autant
function advanceTime(dt) {
  const hours = timeScale * dt;
  simDate.setTime(simDate.getTime() + hours * 3600000);
  updateDateDisplay();
  planetObjects.forEach((p) => p.update(timeScale, dt));
  mainAsteroidBelt.rotation.y += (hours / (4.6 * 8766)) * 2 * Math.PI;
  kuiperBelt.rotation.y += (hours / (250 * 8766)) * 2 * Math.PI;
}

/** Le ciel est à l'infini : il accompagne la caméra. */
function followSky() {
  starfield.position.copy(camera.position);
}

const glareView = new THREE.Vector3();
const glareAim = new THREE.Vector3();
/** Chez une autre étoile, c'est elle qui éclaire ; très loin de toute étoile, la lumière baisse. */
function placeSunlight(guided = false) {
  const light = planetObjects[0]?.sunLight;
  if (!light || !deepSpace) return;
  // Pendant un voyage commenté, le Soleil éclaire toujours : Éris est déjà dans la zone d'une autre étoile
  const home = guided ? null : deepSpace.poiObjects.find((poi) => poi.bodies && chezEtoile(poi, camera.position, deepSpace.poiObjects));
  if (home) light.position.copy(home.mesh.position);
  else light.position.set(0, 0, 0);
  // Face à une étoile éblouissante, l'œil s'adapte : sans cela, son reflet brûle les ailes du vaisseau
  const facing = home ? glareView.copy(light.position).sub(camera.position).normalize().dot(camera.getWorldDirection(glareAim)) : 0;
  const glare = home?.data.surface === "hot" ? 1 - THREE.MathUtils.smoothstep(facing, 0.5, 0.8) : 1;
  light.intensity = home ? 2.2 * glare : 3.6 - 2.6 * THREE.MathUtils.smoothstep(camera.position.length(), 45 * UA, 170 * UA);
}

// La Terre file à 107 000 km/h : tout ce qui est près d'une planète partage sa course.
// On cherche l'astre dominant, et le vaisseau avance avec lui.
const moving = () => [...planetObjects.slice(1).map((p) => p.mesh), ...deepSpace.poiObjects.flatMap((poi) => (poi.local ? [poi.mesh] : (poi.bodies || []).map((b) => b.mesh)))];
const neighbour = { last: new Map(), now: new THREE.Vector3(), delta: new THREE.Vector3() };
function carryShip() {
  const at = spaceship.group.position;
  let best = null;
  let bestRatio = Infinity;
  let gap = Infinity;
  const consider = (mesh, radius, reach) => {
    // Mesuré là où l'astre était à l'image précédente : un trou noir en orbite parcourt en un instant bien plus que sa taille
    const distance = (neighbour.last.get(mesh) || mesh.getWorldPosition(neighbour.delta)).distanceTo(at);
    gap = Math.min(gap, distance - radius);
    if (!reach) return; // le Soleil ne bouge pas
    const ratio = distance / (radius * reach);
    if (ratio < bestRatio) { bestRatio = ratio; best = mesh; }
  };
  planetObjects.forEach((p) => consider(p.mesh, p.visualRadius, p === planetObjects[0] ? 0 : 300));
  deepSpace.poiObjects.forEach((poi) => {
    if (poi.nearEarth) return;
    if (poi.local) return consider(poi.mesh, poi.data.visualRadius, 60);
    const distance = poi.mesh.position.distanceTo(at);
    if (poi.bodies && chezEtoile(poi, at, deepSpace.poiObjects)) {
      gap = Math.min(gap, distance);
      poi.bodies.forEach((body) => consider(body.mesh, Math.max(body.radius, 12), body.center ? 0 : 60));
    } else gap = Math.min(gap, Math.max(0, distance - poi.data.visualRadius));
  });
  spaceship.gap = Math.max(0, gap);
  spaceship.kmPerUnit = kmParUnite(at, deepSpace.poiObjects);

  if (!best) return;
  best.getWorldPosition(neighbour.now);
  const jumping = spaceship.isWarping && spaceship.warpPhase !== "charge";
  const last = neighbour.last.get(best);
  if (last && !jumping) {
    // L'emprise de la planète s'efface en douceur quand on s'en éloigne
    const hold = 1 - THREE.MathUtils.smoothstep(bestRatio, 1, 2);
    neighbour.delta.subVectors(neighbour.now, last).multiplyScalar(hold);
    spaceship.carry(neighbour.delta);
    if (cameraMode === "pilot") camera.position.add(neighbour.delta);
  }
  moving().forEach((mesh) => {
    if (!neighbour.last.has(mesh)) neighbour.last.set(mesh, new THREE.Vector3());
    mesh.getWorldPosition(neighbour.last.get(mesh));
  });
}

// On ne traverse pas une planète
const surface = new THREE.Vector3();
function stayOutside() {
  if (spaceship.isWarping) return;
  planetObjects.forEach((p) => {
    surface.subVectors(spaceship.group.position, p.mesh.position);
    const floor = p.visualRadius * 1.03 + 12;
    if (surface.lengthSq() < floor * floor) spaceship.group.position.copy(p.mesh.position).add(surface.setLength(floor));
  });
  const keepOff = (object, radius) => {
    const center = object.getWorldPosition(new THREE.Vector3());
    surface.subVectors(spaceship.group.position, center);
    const floor = radius * 1.03 + 12;
    if (surface.lengthSq() < floor * floor) spaceship.group.position.copy(center).add(surface.setLength(floor));
  };
  etoileDe(spaceship.group.position, deepSpace.poiObjects)?.bodies.forEach((body) => keepOff(body.mesh, body.radius));
  deepSpace.poiObjects.forEach((poi) => {
    if (poi.local && poi.mesh.position.distanceTo(spaceship.group.position) < poi.data.visualRadius * 2) {
      poi.local.solids.forEach(({ object, radius }) => keepOff(object, radius));
    }
  });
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
      modeBtn.innerHTML = view === "cockpit" ? t("MODE <br>COCKPIT", "COCKPIT <br>MODE") : t("MODE <br>PILOTAGE", "PILOT <br>MODE");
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
      modeBtn.innerHTML = t("MODE <br>ORBITE", "ORBIT<br>MODE");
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

  if (e.code === "Escape" && !(nasaGallery && nasaGallery.isOpen)) closeProximityPrompt();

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
        ? planet.visualRadius * 7.5
        : planet.visualRadius * 5;
    const approachPos = getSunlitApproachPoint(planet.mesh.position, stopDist);
    spaceship.warpTo(approachPos, 0, () => {
      spaceship.lookAt(planet.mesh.position);
      updateInfoPanel(planet.data);
    }, {
      track: () => getSunlitApproachPoint(planet.mesh.position, stopDist),
      facing: () => planet.mesh.position,
    });
  } else {
    const zoomFactor = planet.data.name === "saturn" ? 9 : 6;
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
    follow: poi.nearEarth || Boolean(poi.local),
  };

  highlightMenuButton("poi", poi.data.id);

  // Ce qui bouge pendant qu'on arrive : L2 avec la Terre, Didymos autour du Soleil
  if (poi.nearEarth || poi.local) {
    poi.load();
    const view = () => getSunlitApproachPoint(poi.mesh.position, closeStop(poi));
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
  } else if (cameraMode === "pilot" && spaceship && poi.bodies) {
    // Un système se découvre d'en haut, pour voir ses orbites
    poi.load();
    spaceship.warpTo(systemView(poi), 0, () => {
      spaceship.lookAt(poi.mesh.position);
      showProximityPrompt(poi);
    }, { facing: () => poi.mesh.position });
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
    poi.load();
    const offset = new THREE.Vector3(0, poi.data.visualRadius * 0.4, poi.data.visualRadius * 2.2);
    camera.position.copy(poi.bodies ? systemView(poi) : offset.add(poi.mesh.position));
    controls.target.copy(poi.mesh.position);
    controls.update();
    openPoiGallery(poi.data);
  }
}

/** Distance d'arrêt devant L2 ou un couple d'astéroïdes ; sur un écran vertical, on recule pour voir les deux. */
const closeStop = (poi) => (poi.local ? poi.data.stop * THREE.MathUtils.clamp(1.15 / camera.aspect, 1, 2.5) : 160);

function systemView(poi) {
  const direction = poi.mesh.position.clone().negate().normalize();
  direction.y = 0;
  direction.normalize().y = 0.65;
  const narrow = Math.max(1, 1.1 / camera.aspect); // écran vertical : on recule
  return poi.mesh.position.clone().addScaledVector(direction.normalize(), poi.data.visualRadius * 3.3 * narrow);
}

// Ce que désigne un bouton du menu : où aller, à quelle distance s'arrêter, que montrer en arrivant
function destinationOf(button) {
  const { planet: name, exo, poi: id } = button.dataset;
  if (name) {
    const planet = planetObjects.find((p) => p.data.name === name);
    return planet && {
      target: { name: bodyName(name), object3D: planet.mesh, color: "#00d2ff", data: planet.data, isPoi: false },
      stop: planet.visualRadius * (name === "saturn" ? 7.5 : 5),
      menu: ["planet", name],
      arrive: () => { focusedPlanet = planet; updateInfoPanel(planet.data); },
    };
  }
  if (exo) {
    const [systemId, letter] = exo.split(":");
    const system = deepSpace.poiObjects.find((p) => p.data.id === systemId);
    const body = system.bodies.find((b) => b.key === letter);
    return {
      target: exoTarget(system, body), stop: viewDistance(body), menu: ["exo", exo],
      load: system.load, arrive: () => updateInfoPanel(exoInfo(system, body)),
    };
  }
  const poi = deepSpace.poiObjects.find((p) => p.data.id === id);
  if (poi) {
    return {
      target: { name: poi.data.name, object3D: poi.mesh, color: poi.data.color, data: poi.data, isPoi: true, follow: poi.nearEarth || Boolean(poi.local) },
      stop: poi.nearEarth || poi.local ? closeStop(poi) : poi.data.category === "probe" ? 1000 : Math.max(1500, poi.data.visualRadius * 3.1),
      menu: ["poi", id], load: poi.load, arrive: () => showProximityPrompt(poi),
    };
  }
  // Le trou de ver n'est pas une destination du fichier : son bouton porte sa cible
  return button.target?.isObject3D && {
    target: { name: button.textContent.trim(), object3D: button.target, color: "#9d7bff", data: { id }, isPoi: false },
    stop: Number(button.dataset.stop), menu: ["poi", id], arrive: () => {},
  };
}

function beginCourse(destination) {
  if (cameraMode !== "pilot") setCameraMode("pilot");
  orbit.stop();
  focusedPlanet = null;
  document.getElementById("planet-info-panel")?.classList.add("hidden");
  destination.load?.();
  activeTarget = destination.target;
  highlightMenuButton(...destination.menu);
}

// Ce que font les boutons de la manette
function padActions() {
  const visible = (selector) => [...document.querySelectorAll(selector)].find((el) => el.offsetWidth && !el.disabled);
  const busy = () => document.body.classList.contains("scripted") || tour?.active;
  const start = () => { if (launchSequence?.isActive) visible("#btn-launch-voice")?.click(); };
  return {
    launch: start,
    main() {
      if (launchSequence?.isActive) return start();
      if (tour?.active) return visible('#tour [data-do="next"]')?.click();
      if (!nasaGallery?.isOpen) visible(".context-action, #btn-open-poi, .sv-coucou, .sv-fiche [data-do='repartir']")?.click();
    },
    back() {
      if (launchSequence?.isActive) return launchSequence.finish();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    },
    jump: () => { if (!busy()) course?.jump(); },
    view: () => { if (!busy() && !launchSequence?.isActive) cycleView(); },
    pause: () => document.getElementById("btn-pause")?.click(),
    course: (step) => { if (!busy() && !launchSequence?.isActive) course?.cycle(step); },
  };
}

/** Où s'arrêter devant un astre. Une étoile à neutrons est plus petite que le vaisseau : on garde un peu de recul. */
const viewDistance = (body) => (body.data.surface === "blackhole" ? 150 : Math.max(body.radius * 5, 45));

/** « TRAPPIST-1 e », mais « Sirius B » ou « Siwarha » si l'astre a son propre nom. */
function bodyTitle(system, body) {
  if (body.data.name) return typeof body.data.name === "string" ? body.data.name : t(body.data.name.fr, body.data.name.en);
  return body.center ? system.data.name : `${system.data.name} ${body.data.letter}`;
}

function exoTarget(system, body) {
  return { name: bodyTitle(system, body), object3D: body.mesh, color: system.data.color, data: { id: system.data.id }, isPoi: false, follow: true };
}

function exoInfo(system, body) {
  const { text, temp, kind, gas, spin } = body.data;
  return {
    name: bodyTitle(system, body),
    info: {
      description: text ? t(text.fr, text.en) : system.data.description,
      temp_avg: temp ? t(temp.fr, temp.en) : t("inconnue", "unknown"),
      composition: kind ? t(kind.fr, kind.en) : gas ? t("Gaz", "Gas") : t("Roche", "Rock"),
    },
    rotationText: spin ? t(spin.fr, spin.en) : body.data.surface || body.data.locked === false
      ? t("inconnue", "unknown")
      : t("sans doute une face toujours tournée vers l'étoile", "probably one side always facing its star"),
  };
}

// Une planète d'un autre système : on arrive du côté éclairé par son étoile
function travelToExoplanet(system, body) {
  focusedPlanet = null;
  system.load();
  activeTarget = exoTarget(system, body);
  highlightMenuButton("exo", `${system.data.id}:${body.key}`);

  const where = () => body.mesh.getWorldPosition(new THREE.Vector3());
  const view = () => {
    const planet = where();
    if (body.center) return getSunlitApproachPoint(planet, viewDistance(body));
    const toStar = system.mesh.position.clone().sub(planet).normalize();
    // Un astre lumineux se regarde avec son étoile voisine en arrière-plan
    if (body.data.surface) {
      toStar.negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.3).y = body.data.surface === "blackhole" ? 0.36 : 0.2;
      return planet.addScaledVector(toStar.normalize(), viewDistance(body));
    }
    toStar.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.68).y = 0.22;
    // Plus près d'une petite planète, plus loin d'une géante
    const distance = viewDistance(body);
    return planet.addScaledVector(toStar.normalize(), distance);
  };
  const show = () => updateInfoPanel(exoInfo(system, body));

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

// Caméra libre : elle accompagne L2 ou une planète d'un autre système
const followed = { object: null, last: new THREE.Vector3(), now: new THREE.Vector3() };
function followTarget() {
  const object = cameraMode === "orbit" && activeTarget?.follow ? activeTarget.object3D : null;
  if (object) {
    object.getWorldPosition(followed.now);
    if (followed.object === object) {
      const delta = followed.now.clone().sub(followed.last);
      camera.position.add(delta);
      controls.target.add(delta);
    }
    followed.last.copy(followed.now);
  }
  followed.object = object;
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

// Le système vu de haut, jusqu'à Jupiter
const OVERVIEW = new THREE.Vector3(0.6, 5.2, 9.5).multiplyScalar(UA);
function resetView() {
  focusedPlanet = null;
  highlightMenuButton(null, null);

  const panel = document.getElementById("planet-info-panel");
  if (panel) panel.classList.add("hidden");

  if (cameraMode === "pilot" && spaceship) {
    spaceship.warpTo(OVERVIEW, 0, () => {
      spaceship.lookAt(new THREE.Vector3(0, 0, 0));
    }, { facing: () => new THREE.Vector3(0, 0, 0) });
  } else {
    camera.position.copy(OVERVIEW);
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
  // Sur téléphone ce sont des onglets : il y en a toujours un d'ouvert
  head.addEventListener("click", () => openMenuSection(group.hidden || document.body.classList.contains("compact") ? id : null));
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
  // Un même astre peut figurer dans deux volets : celui qui est ouvert d'abord
  const all = [...document.querySelectorAll(`#planet-menu [data-${type}="${id}"]`)];
  const el = all.find((button) => !button.closest(".menu-group")?.hidden) || all.find((button) => button.matches(".star-btn")) || all[0];
  if (!el) return;
  const section = el.closest(".menu-group");
  all.filter((button) => button.closest(".menu-group") === section).forEach((button) => button.classList.add("active"));
  setTimeout(() => el.scrollIntoView({ block: "nearest" }));
  const next = el.nextElementSibling;
  const systemGroup = el.closest(".system-group") || (el.matches(".star-btn") && next?.matches(".system-group") ? next : null);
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
  modeBtn.innerHTML = t("MODE <br>PILOTAGE", "PILOT <br>MODE");
  modeBtn.addEventListener("click", () => {
    cycleView();
  });
  menuContainer.appendChild(modeBtn);

  // Visites guidées : le choix des quatre parcours
  const tours = document.createElement("button");
  tours.type = "button";
  tours.className = "menu-tours";
  tours.innerHTML = `🎧<br>${t("Visites guidées", "Guided tours")}`;
  tours.addEventListener("click", () => voyage?.offer(""));
  menuContainer.appendChild(tours);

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

    const astre = document.createElement("span");
    astre.className = "astre";
    astre.dataset.nom = bodyName(name);
    astre.append(img);
    astre.addEventListener("click", (e) => { if (e.target === astre) img.click(); });
    solarGroup.appendChild(astre);
  });

  // Une vue d'ensemble, puis l'étoile et ce qui tourne autour
  const addBodies = (group, poi) => {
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
      btn.dataset.exo = `${poi.data.id}:${body.key}`;
      btn.style.backgroundImage = body.data.surface
        ? `radial-gradient(circle at 40% 38%, #fff, ${body.data.color} 45%, #0008)` : `url(img/gen/${body.data.texture}.webp)`;
      btn.style.backgroundColor = body.data.color;
      btn.textContent = body.data.letter;
      btn.title = bodyTitle(poi, body);
      btn.addEventListener("click", () => travelToExoplanet(poi, body));
      group.appendChild(btn);
    });
  };
  (deepSpace?.poiObjects || []).filter((poi) => poi.bodies && poi.data.menu !== "stars")
    .forEach((poi) => addBodies(addSystem(systemsGroup, poi.data.name, false), poi));

  // --- VOLET ÉTOILES : un exemple réel de chaque type ---
  const starsGroup = addMenuSection(menuContainer, "stars", t("Étoiles", "Stars"), false);
  (destinationsData.starTypes || []).forEach((type) => {
    const [id, key] = type.goto.split(":");
    const poi = deepSpace.poiObjects.find((p) => p.data.id === id);
    const body = poi?.bodies?.find((b) => b.key === key);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "poi-btn star-btn";
    btn.style.setProperty("--poi-color", type.color);
    const example = body ? bodyTitle(poi, body) : bodyName(id);
    btn.title = `${t(type.fr, type.en)} (${example})`;
    btn.innerHTML = `<i></i><span class="poi-btn-name">${t(type.fr, type.en)}</span><small>${example}</small>`;
    if (body) {
      btn.dataset.exo = type.goto;
      btn.addEventListener("click", () => travelToExoplanet(poi, body));
    } else {
      btn.dataset.planet = id; // le Soleil : on arrive dans le système solaire
      btn.addEventListener("click", () => {
        highlightMenuButton("planet", id);
        focusOnPlanet(planetObjects.find((p) => p.data.name === id));
      });
    }
    starsGroup.appendChild(btn);
    if (poi?.data.menu !== "stars" || poi.bodies.length < 2) return;
    // Ses voisins, dépliés quand on y est
    const group = document.createElement("div");
    group.className = "system-group";
    group.hidden = true;
    starsGroup.appendChild(group);
    addBodies(group, poi);
  });

  // --- VOLET UNIVERS, rangé par catégories ---
  const universeGroup = addMenuSection(menuContainer, "universe", t("Univers", "Universe"), true);
  const categories = [
    [["observatory", "probe"], t("Sondes", "Probes")],
    [["nebula", "remnant"], t("Nébuleuses", "Nebulae")],
    [["core", "galaxy", "deepfield"], t("Galaxies", "Galaxies")],
    [["blackhole", "comet", "asteroid"], t("Curiosités", "Wonders")],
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

  // Saturne : un saut au milieu des blocs de glace
  document.getElementById("btn-rings").addEventListener("click", () => {
    document.getElementById("planet-info-panel").classList.add("hidden");
    if (cameraMode === "orbit") setCameraMode("pilot");
    spaceship.warpTo(ringFlight.spot().position, 0, null, { track: () => ringFlight.spot().position, facing: () => ringFlight.spot().look });
  });

  // --- BOUTON PROXIMITÉ POI ---
  // La bannière revient à la prochaine arrivée ; Entrée ouvre toujours le lieu
  document.getElementById("btn-close-poi")?.addEventListener("click", closeProximityPrompt);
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
    // x1 : une heure par seconde. Le curseur accélère vite, jusqu'à 13 jours par seconde
    speedSlider.title = t("x1 : une seconde vaut une heure", "x1: one second is one hour");
    speedSlider.addEventListener("input", (e) => {
      const value = parseFloat(e.target.value);
      timeScale = value <= 1 ? value : Math.round(value ** 2.5 * 10) / 10;
      speedValue.textContent = timeScale.toFixed(timeScale < 10 ? 1 : 0);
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

function closeProximityPrompt() {
  document.getElementById("proximity-prompt")?.classList.add("hidden");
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
  write(sectorEl, sector);

  // 2. Vitesse
  const speedEl = document.getElementById("hud-speed-value");
  if (speedEl) {
    if (spaceship.isWarping && spaceship.warpPhase === "charge") {
      const seconds = spaceship.warpDuration * (spaceship.warpExitAt - spaceship.warpJumpAt);
      spaceship.warpText = formatVitesse(distanceKm(spaceship.warpStartPos, spaceship.warpTarget, deepSpace.poiObjects) / seconds);
    }
    write(speedEl, spaceship.getFormattedSpeed());
  }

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
    const dist = formatKm(distanceKm(spaceship.group.position, targetWorldPos, deepSpace.poiObjects));

    write(targetEl, `${activeTarget.name} · ${dist}`);

    if (wp && cameraMode === "pilot" && !(nasaGallery && nasaGallery.isOpen)) {
      const { width: w, height: h } = view;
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
      wp.style.translate = `${sx}px ${sy}px`; // déplacé sans toucher à la mise en page
      write(document.getElementById("wp-label"), activeTarget.name);
      write(document.getElementById("wp-dist"), dist);
      wp.classList.remove("hidden");
    } else if (wp) {
      wp.classList.add("hidden");
    }
  } else {
    write(targetEl, "—");
    if (wp) wp.classList.add("hidden");
  }
}

function onWindowResize() {
  const container = document.getElementById("world");
  view.width = container.clientWidth;
  view.height = container.clientHeight;
  camera.aspect = view.width / view.height;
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
  quality.update((now - lastFrameTime) / 1000, document.hidden || now < quietUntil || Boolean(document.getElementById("boot")) || spaceship?.isWarping);
  lastFrameTime = now;

  gamepad.update();

  if (launchSequence && launchSequence.isActive) {
    if (!launchSequence.prepared) return; // l'image d'accueil est encore devant
    launchSequence.update(dt);
    return;
  }

  cockpit?.update();
  tour?.update(!spaceship.isWarping && !wormhole?.active && !nasaGallery?.isOpen && !document.getElementById("boot") && !document.body.classList.contains("no-ui"));

  if (survol?.active) {
    ringFlight?.leave();
    atmosphere.reset();
    survol.update(dt);
    return;
  }

  // Voyage commenté : il tient la caméra, le temps tourne au ralenti
  if (voyage?.active || wormhole?.active || realScale?.active || asteroidRush?.active || blackHole?.active) ringFlight?.leave();
  if (voyage?.active) {
    if (!isPaused) advanceTime(dt * voyage.timeFactor);
    voyage.update(dt);
    if (bloomPass) bloomPass.strength = 0.3;
    followSky();
    placeSunlight(true);
    planetObjects.forEach((p) => p.updateView(camera));
    composer.render();
    return;
  }

  // De l'autre côté du trou de ver, le système solaire attend
  if (wormhole?.active) {
    atmosphere.reset();
    spaceship.gap = 0;
    wormhole.update(dt);
    return;
  }

  // Échelle réelle : seuls le Soleil, les planètes et leurs lunes sont dessinés
  if (realScale?.active) {
    atmosphere.reset();
    if (!isPaused) advanceTime(dt);
    realScale.update(dt);
    followSky();
    composer.render();
    return;
  }

  // --- MOUVEMENT DU SYSTÈME SOLAIRE ---
  if (!isPaused) {
    let oldFocusPos = new THREE.Vector3();
    if (focusedPlanet) {
      oldFocusPos.copy(focusedPlanet.mesh.position);
    }

    advanceTime(dt);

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

  deepSpace?.advance(isPaused ? 0 : timeScale * dt, simDate.getTime());
  planetObjects.forEach((p) => p.requestDetail(camera.position, activeTarget?.object3D === p.mesh));

  // --- VAISSEAU & ESPACE PROFOND ---
  const modalOpen = nasaGallery && nasaGallery.isOpen;
  if (spaceship) {
    const scripted = asteroidRush?.active || blackHole?.active;
    if (scripted) orbit.stop();
    if (deepSpace && !scripted) carryShip();
    else neighbour.last.clear();
    if (asteroidRush?.active) asteroidRush.update(dt);
    else if (blackHole?.active) blackHole.update(dt);
    else {
      course?.update(cameraMode === "pilot");
      ringFlight?.guide();
      spaceship.update(dt, cameraMode === "pilot" && !modalOpen && !tour?.active);
      orbit.step(dt, planetObjects.find((p) => p.data.name === "earth"), camera);
      if (!orbit.active) stayOutside();
      if (cameraMode === "pilot") {
        spaceship.updateChaseCamera(camera, dt);
      }
      blackHole?.watch();
      wormhole?.watch();
      ringFlight?.update(isPaused ? 0 : dt, cameraMode === "pilot");
      const mars = planetObjects.find((p) => p.data.name === "mars");
      const nearMars = mars && spaceship.group.position.distanceTo(mars.mesh.position) < mars.visualRadius * 8;
      survolButton?.classList.toggle("hidden", !nearMars || spaceship.isWarping || cameraMode !== "pilot" || modalOpen);
    }
    const flash = hyperspace.update(dt, spaceship, camera, cameraMode === "pilot");
    // Vu de derrière, le vaisseau remplit le centre de l'image : on y adoucit le halo
    const chase = cameraMode === "pilot" && !spaceship.cockpitView;
    if (bloomPass) bloomPass.strength = (chase ? 0.22 : 0.42) + flash * 0.7;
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

  followSky();
  placeSunlight();
  planetObjects.forEach((p) => p.updateView(camera));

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

const dateFormat = new Intl.DateTimeFormat(LOCALE);
function updateDateDisplay() {
  write(dateDisplay, dateFormat.format(simDate));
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
  document.getElementById("btn-rings").hidden = planetData.name !== "saturn";
  document.getElementById("btn-survol").hidden = planetData.name !== "mars";
  document.getElementById("btn-planet-nasa").hidden = !planetData.info?.image;
  lastInfo = { data: planetData, target: activeTarget };
  poche?.place(planetData.name);
  panel.classList.remove("hidden");
}

init();
