/**
 * Survol de Mars : on quitte l'orbite, on traverse l'atmosphère et on vole au ras du vrai relief.
 * Une scène à part, en mètres (le système solaire est à 20 km par unité, un canyon y serait invisible).
 * Terrain et ciel : js/TerrainMars.js. Sol : js/ReliefMars.js. Robots : js/RobotsMars.js.
 * Chargé à la demande depuis js/main.js.
 */
import * as THREE from "three";
import { t, LOCALE } from "./i18n.js";
import { sfx } from "./Sfx.js";
import { stamp } from "./Carnet.js";
import { touche } from "./Clavier.js";
import { RAYON, latitude, longitude, versPoint } from "./ReliefMars.js";
import { creerTerrain } from "./TerrainMars.js";
import { creerEffets } from "./EffetsMars.js";
import { ROBOTS, creerRobot } from "./RobotsMars.js";

const { clamp, lerp, smoothstep, degToRad } = THREE.MathUtils;
const PLAFOND = 170000; // au-dessus, retour en orbite

/** On arrive juste avant le bord : le sol se dérobe sous le vaisseau. cap : direction du vol ; soleil : [hauteur, azimut] en degrés. */
const SITES = [
  { id: "marineris", nom: "Valles Marineris", lat: -12.142, lon: 298.076, cap: 210, agl: 240, soleil: [19, 285], texte: t("4 000 km de canyons, jusqu'à 7 km de profondeur", "4,000 km of canyons, up to 7 km deep") },
  { id: "olympus", nom: "Olympus Mons", lat: 17.62, lon: 226.53, cap: 2, agl: 260, soleil: [20, 80], texte: t("Le plus haut volcan connu : 21 km au-dessus du niveau moyen", "The tallest known volcano: 21 km above the mean level") },
  { id: "noctis", nom: "Noctis Labyrinthus", lat: -7.12, lon: 260.56, cap: 60, agl: 240, soleil: [16, 130], texte: t("Le labyrinthe de la nuit", "The labyrinth of the night") },
  { id: "hellas", nom: "Hellas Planitia", lat: -31.5, lon: 52.5, cap: 108, agl: 500, soleil: [18, 50], texte: t("Le fond de Mars : 8 km sous le niveau moyen", "The bottom of Mars: 8 km below the mean level") },
];

// Repères affichés en volant : nom, latitude, longitude est, rayon en km
const LIEUX = [
  ["Olympus Mons", 18.6, 226.2, 330], ["Ascraeus Mons", 11.9, 255.9, 230], ["Pavonis Mons", 1.5, 247, 190], ["Arsia Mons", -8.3, 239.9, 220], ["Alba Mons", 40.5, 250.4, 500],
  ["Noctis Labyrinthus", -6.9, 258.8, 380], ["Ius Chasma", -7.2, 275, 230], ["Tithonium Chasma", -4.6, 275.5, 130], ["Hebes Chasma", -1.1, 283.8, 130], ["Ophir Chasma", -4, 287.8, 130], ["Candor Chasma", -6.5, 289, 170], ["Melas Chasma", -10.5, 287.5, 200], ["Coprates Chasma", -13.5, 299, 420], ["Eos Chasma", -12.6, 320, 300],
  ["Kasei Valles", 24.5, 295, 500], ["Ares Vallis", 10, 334, 420], ["Argyre Planitia", -49.7, 316, 600], ["Hellas Planitia", -42.4, 70.5, 1100], ["Isidis Planitia", 12.9, 87, 620], ["Syrtis Major", 8.4, 69.5, 480],
  [t("Cratère Jezero", "Jezero Crater"), 18.4, 77.5, 60], [t("Cratère Gale", "Gale Crater"), -5.4, 137.8, 110], [t("Cratère Gusev", "Gusev Crater"), -14.5, 175.4, 100], ["Elysium Mons", 25, 147.2, 260], ["Elysium Planitia", 3, 150, 900], ["Meridiani Planum", -2, 354, 420], ["Utopia Planitia", 46, 118, 1400], ["Arabia Terra", 21, 6, 1400], ["Chryse Planitia", 28, 320, 650], ["Amazonis Planitia", 25, 197, 1200], ["Acidalia Planitia", 50, 339, 1100], ["Lunae Planum", 10, 294, 700],
  [t("Calotte polaire nord", "North polar cap"), 90, 0, 750], [t("Calotte polaire sud", "South polar cap"), -90, 0, 600], ["Vastitas Borealis", 75, 30, 1600],
].map(([nom, lat, lon, km]) => ({ nom, d: versPoint(lat, lon), km })).sort((a, b) => a.km - b.km);

const HEURES = [
  { icone: "☀️", nom: t("Jour", "Day") },
  { icone: "🌅", nom: t("Couchant", "Sunset") },
  { icone: "🌌", nom: t("Nuit", "Night") },
];

export function creerSurvol(ctx, { onLeave }) {
  const { ship, renderer, composer } = ctx;
  const sound = sfx(ctx.audio);
  const leger = matchMedia("(pointer: coarse)").matches || innerWidth <= 820;
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const world = document.getElementById("world");

  const ui = document.createElement("div");
  ui.id = "survol";
  ui.className = "game-ui hidden";
  ui.innerHTML = `
    <div class="sv-voile"><p></p><div><i></i></div></div>
    <div class="sv-titre" aria-live="polite"><strong></strong><span></span></div>
    <div class="sv-infos"><b data-s="lieu"></b><span><small>${t("SOL", "GROUND")}</small><em data-s="alt"></em></span><span><small>${t("VITESSE", "SPEED")}</small><em data-s="vitesse"></em></span></div>
    <div class="sv-balises"></div>
    <p class="sv-aide"></p>
    <div class="sv-bulle" role="status"></div>
    <article class="sv-fiche"><h3></h3><small></small><p></p><div><button type="button" data-do="encore">👋 ${t("Encore !", "Again!")}</button><button type="button" data-do="repartir">🚀 ${t("Repartir", "Fly on")}</button></div></article>
    <button type="button" class="sv-coucou" hidden></button>
    <div class="sv-barre">
      <button type="button" data-do="lieux" aria-expanded="false">📍 <span>${t("Lieux et robots", "Places and robots")}</span></button>
      <button type="button" data-do="heure"></button>
      <button type="button" data-do="vue" aria-label="${t("Changer de vue", "Change view")}">🎥 <span>${t("Vue", "View")}</span></button>
      <button type="button" data-do="quitter">↩ <span>${t("Orbite", "Orbit")}</span></button>
    </div>
    <div class="sv-menu" hidden></div>`;
  world.append(ui);
  const $ = (s) => ui.querySelector(s);
  const ecrire = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const info = (k) => $(`[data-s="${k}"]`);

  let actif = false, phase = null; // charge | descente | vol | coucou
  let scene = null, camera = null, terrain = null, effets = null, robots = [], sunLight = null, hemi = null;
  let home = null, clock = 0, demande = 0;

  // Le vaisseau : position dans le repère de Mars (en mètres), cap horizontal, pente du nez
  const P = [0, 0, 0];
  const up = new THREE.Vector3(0, 1, 0), cap = new THREE.Vector3(0, 0, -1), droite = new THREE.Vector3(1, 0, 0), avant = new THREE.Vector3(0, 0, -1);
  const nord = new THREE.Vector3(), est = new THREE.Vector3(), haut = new THREE.Vector3();
  const moved = [0, 0, 0];
  const v = new THREE.Vector3(), w = new THREE.Vector3(), base = new THREE.Matrix4(), pose = new THREE.Quaternion(), retard = new THREE.Quaternion();
  const Z = new THREE.Vector3(0, 0, 1);
  let pente = 0, roulis = 0, virage = 0, gaz = 1, vitesse = 0, agl = 0, sol = 0, secousse = 0;
  let descente = null, hote = null, cible = null;
  let soleilBut = null;
  let heure = 0, soleilH = 18, soleilA = 200, soir = 0, jourH = 18;
  let interieur = false, dernierLieu = "", titreFin = 0, indice = 0, fete = false, tampon = false, plongeon = 0;
  const poussiere = new THREE.Color();

  const d3 = [0, 0, 0];
  const direction = (x, y, z) => { const r = Math.hypot(x, y, z); d3[0] = x / r; d3[1] = y / r; d3[2] = z / r; return r; };
  const solSous = (x, y, z) => { direction(x, y, z); return terrain.relief.sous(d3); };

  function repere() {
    const r = Math.hypot(...P);
    up.set(P[0] / r, P[1] / r, P[2] / r);
    cap.addScaledVector(up, -cap.dot(up)).normalize();
    droite.crossVectors(cap, up).normalize();
    avant.copy(cap).multiplyScalar(Math.cos(pente)).addScaledVector(up, Math.sin(pente));
    est.set(0, 1, 0).cross(up);
    if (est.lengthSq() < 1e-6) est.set(0, 0, -1);
    est.normalize();
    nord.crossVectors(up, est);
    return r - RAYON;
  }
  const versCap = (deg, out) => out.copy(nord).multiplyScalar(Math.cos(degToRad(deg))).addScaledVector(est, Math.sin(degToRad(deg)));

  function placer(lat, lon, deg, hauteur) {
    versPoint(lat, lon, d3);
    const h = RAYON + terrain.relief.sous(d3) + hauteur;
    for (let k = 0; k < 3; k++) P[k] = d3[k] * h;
    cap.set(0.3, 0.5, 0.8);
    repere();
    cap.copy(versCap(deg, v));
    pente = 0;
    repere();
  }

  function titre(grand, petit, secondes = 5) {
    const el = $(".sv-titre");
    ecrire(el.children[0], grand);
    ecrire(el.children[1], petit || "");
    el.classList.add("on");
    titreFin = clock + secondes;
  }

  // --- Entrer, sortir ---
  async function entrer(id = "marineris") {
    if (actif) return;
    actif = true;
    phase = "charge";
    const moi = ++demande;
    home = { position: ship.group.position.clone(), yaw: ship.yaw, pitch: ship.pitch };
    ship.cancelWarp();
    ship.velocity.set(0, 0, 0);
    ship.keys.clear();
    document.body.classList.add("scripted", "mars-flight");
    ui.className = "game-ui charge";
    const voile = $(".sv-voile");
    voile.querySelector("p").textContent = t("Cartographie de Mars…", "Mapping Mars…");
    const bar = voile.querySelector("i");
    const progres = (p) => { bar.style.transform = `scaleX(${p})`; };
    progres(0.03);
    window.dispatchEvent(new Event("resize"));
    try {
      const nouvelle = new THREE.Scene();
      const neuf = await creerTerrain({ scene: nouvelle, places: ROBOTS.map((r) => [r.lat, r.lon]), leger, avance: (p) => progres(0.03 + p * 0.72) });
      if (moi !== demande) return neuf.fermer();
      scene = nouvelle;
      terrain = neuf;
      camera = new THREE.PerspectiveCamera(58, 1, 1, 8e6);
      effets = creerEffets({ scene, terrain, leger });
      sunLight = new THREE.DirectionalLight(0xffffff, 3);
      hemi = new THREE.HemisphereLight(0xffffff, 0x8a4a2a, 1);
      scene.add(sunLight, sunLight.target, hemi);
      robots = ROBOTS.map((fiche) => {
        const r = creerRobot(fiche);
        versPoint(fiche.lat, fiche.lon, d3);
        const h = RAYON + terrain.relief.sous(d3);
        r.at = [d3[0] * h, d3[1] * h, d3[2] * h];
        r.up = new THREE.Vector3(...d3);
        // L'assise suit la pente du sol, et l'avant regarde le visiteur
        const e = new THREE.Vector3(0, 1, 0).cross(r.up).normalize(), n = new THREE.Vector3().crossVectors(r.up, e);
        const q = (a, b) => { const x = [0, 1, 2].map((k) => r.at[k] + e.getComponent(k) * a + n.getComponent(k) * b); const s = RAYON + solSous(...x); return new THREE.Vector3(d3[0] * s, d3[1] * s, d3[2] * s); };
        const normal = q(1.5, 0).sub(q(-1.5, 0)).cross(q(0, 1.5).sub(q(0, -1.5))).normalize();
        const vue = degToRad(fiche.vue ?? 150); // ce que la caméra regarde derrière lui
        r.regard = n.clone().multiplyScalar(Math.cos(vue)).addScaledVector(e, Math.sin(vue));
        const front = r.regard.clone().negate().applyAxisAngle(normal, 0.62);
        front.addScaledVector(normal, -front.dot(normal)).normalize();
        r.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(front, normal), normal, front.clone().negate()));
        r.vu = false;
        scene.add(r.group);
        r.pierres = effets.gravier(r);
        return r;
      });
      ship.group.add(effets.plasma);
      scene.add(ship.group);
      ship.group.visible = true;
      if (ship.engineTrail) ship.engineTrail.visible = false;
      composer.passes[0].scene = scene;
      composer.passes[0].camera = camera;
      phase = "pret";
      plonger(id, true);
      // On attend que le globe soit dessiné avant de lever le voile
      bar.parentNode.style.opacity = 1;
      const debut = performance.now();
      const attendre = () => {
        if (moi !== demande) return;
        const n = terrain.manque;
        progres(0.75 + 0.25 * Math.min(1, (performance.now() - debut) / 2500) * (n ? 0.9 : 1));
        if ((clock > 0.1 && n === 0) || performance.now() - debut > 9000) lever();
        else setTimeout(attendre, 60);
      };
      attendre();
    } catch (error) {
      console.error("Survol de Mars indisponible :", error);
      voile.querySelector("p").textContent = t("Le relief de Mars n'a pas pu être chargé. Vérifie ta connexion et réessaie.", "The terrain of Mars could not be loaded. Check your connection and try again.");
      setTimeout(() => { if (moi === demande) quitter(); }, 3500);
    }
  }

  function lever() {
    ui.className = "game-ui vol";
    phase = "descente";
    clock = 0;
    titre(descente.site.nom, descente.site.texte, 6);
    sound.noise(90, 500, 5, 0.35);
  }

  const lieuDe = (id) => SITES.find((s) => s.id === id) || null;

  /** Plongée vers un site ou un robot ; `loin` : depuis l'orbite, sinon un simple bond. */
  function plonger(id, loin) {
    const robot = robots.find((r) => r.fiche.id === id);
    const site = robot
      ? { id, nom: robot.fiche.nom, texte: robot.fiche.lieu, robot }
      : lieuDe(id) || SITES[0];
    cible = robot || null;
    if (robot) {
      // On arrive face au robot, un peu en retrait
      const f = robot.fiche;
      const deg = (f.vue ?? 150);
      versPoint(f.lat, f.lon, d3);
      placer(f.lat, f.lon, deg, 60);
      for (let k = 0; k < 3; k++) P[k] -= cap.getComponent(k) * 620;
      const r = direction(...P), h = RAYON + terrain.relief.sous(d3) + 70;
      for (let k = 0; k < 3; k++) P[k] *= h / r;
      soleilA = deg + 205;
      jourH = 24;
    } else {
      placer(site.lat, site.lon, site.cap, site.agl);
      [jourH, soleilA] = site.soleil;
    }
    repere();
    const arrivee = [...P];
    const fin = Math.hypot(...P) - RAYON;
    descente = {
      site, temps: 0, loin,
      duree: loin ? 15 : 6.5, haut: loin ? 300000 : 26000, recul: loin ? 1150000 : 90000,
      arrivee, cap: cap.clone(), up: up.clone(), fin,
    };
    hote = soleilBut = null;
    gaz = 1;
    effets.oublier();
    avancerDescente(0);
    poserCamera(0, true);
    dernierLieu = "";
  }

  function bondir(id) {
    fermerMenu();
    if (phase === "charge" || phase === "pret") return;
    phase = "bond";
    ui.classList.remove("rencontre");
    ui.classList.add("flash");
    sound.noise(300, 2400, 0.9, 0.3);
    setTimeout(() => {
      if (!actif) return;
      plonger(id, false);
      phase = "descente";
      titre(descente.site.nom, descente.site.texte, 5);
      setTimeout(() => ui.classList.remove("flash"), 450);
    }, 420);
  }

  function quitter() {
    if (!actif) return;
    demande += 1;
    actif = false;
    phase = null;
    ui.className = "game-ui hidden";
    fermerMenu();
    if (scene) {
      composer.passes[0].scene = ctx.scene;
      composer.passes[0].camera = ctx.camera;
      robots.forEach((r) => { scene.remove(r.group); r.liberer(); });
      ctx.scene.add(ship.group); // quitte du même coup la scène de Mars
      effets.plasma.removeFromParent();
      effets.liberer();
      terrain.fermer();
      scene = terrain = effets = camera = null;
      robots = [];
    }
    ship.group.visible = ship.visualGroup.visible = true;
    if (ship.engineTrail) ship.engineTrail.visible = true;
    ship.group.position.copy(home.position);
    ship.yaw = home.yaw;
    ship.pitch = home.pitch;
    ship.roll = 0;
    ship.isBoosting = false;
    ship.speed = 0;
    ship.velocity.set(0, 0, 0);
    ship.updateTransform();
    ship.keys.clear();
    ship._camShipPos = null;
    ship.snapCamera = true;
    document.body.classList.remove("scripted", "mars-flight");
    window.dispatchEvent(new Event("resize"));
    onLeave?.();
  }

  // --- Descente ---
  function avancerDescente(dt) {
    const D = descente;
    // Le sol d'arrivée n'est pas encore fin : on ralentit un peu au lieu d'arriver dans le flou
    const k0 = D.temps / D.duree;
    D.temps += dt * (k0 > 0.72 && terrain.manque > 24 ? 0.4 : 1);
    const k = Math.min(1, D.temps / D.duree);
    const reste = D.recul * (1 - k) ** 3.4;
    const altitude = D.fin + D.haut * (1 - k) ** 3;
    const avantP = [...P];
    // Recul le long du grand cercle
    const angle = -reste / RAYON;
    v.copy(D.up).multiplyScalar(Math.cos(angle)).addScaledVector(D.cap, Math.sin(angle));
    w.copy(D.cap).multiplyScalar(Math.cos(angle)).addScaledVector(D.up, -Math.sin(angle));
    let r = RAYON + altitude;
    const floor = RAYON + terrain.relief.sous([v.x, v.y, v.z]) + 55;
    if (r < floor) r = floor;
    P[0] = v.x * r; P[1] = v.y * r; P[2] = v.z * r;
    cap.copy(w);
    if (dt > 0) {
      for (let i = 0; i < 3; i++) moved[i] = P[i] - avantP[i];
      const pas = Math.hypot(...moved) || 1;
      vitesse = pas / dt;
      const plonge = Math.asin(clamp((moved[0] * up.x + moved[1] * up.y + moved[2] * up.z) / pas, -1, 1));
      pente = lerp(pente, clamp(plonge, -0.75, 0.3) * 0.85 * smoothstep(1 - k, 0.04, 0.34), Math.min(1, dt * 3));
    } else {
      moved.fill(0);
      pente = -0.3;
      vitesse = 20000;
    }
    const alt = repere();
    sol = solSous(...P);
    agl = alt - sol;
    virage = lerp(virage, 0, 0.1);
    // Échauffement entre 110 et 30 km
    const chaud = D.loin && dt ? smoothstep(vitesse, 9000, 40000) * smoothstep(alt, 26000, 60000) * (1 - smoothstep(alt, 95000, 170000)) : 0;
    effets.chauffer(chaud, dt);
    secousse = calme ? 0 : chaud * 0.5;
    if (k >= 1) {
      phase = "vol";
      vitesse = croisiere();
      plongeon = D.site.robot ? 0 : 26;
      gaz = D.site.robot ? 1 : 1.4;
      effets.chauffer(0, 0);
      if (D.loin) stamp("mars-survol");
      aide();
    }
  }

  // --- Pilotage ---
  // Plus on est haut, plus on va vite : le paysage défile toujours au même rythme
  const croisiere = () => 75 + 0.62 * Math.max(0, agl) ** 0.94;

  function piloter(dt) {
    const key = (...codes) => codes.some((c) => ship.keys.has(c));
    const pad = ship.axes;
    const tourne = clamp((key("KeyA", "ArrowLeft") ? 1 : 0) - (key("KeyD", "ArrowRight") ? 1 : 0) + pad.turn, -1, 1);
    const monte = clamp((key("ArrowUp", "KeyE", "KeyR") ? 1 : 0) - (key("ArrowDown", "KeyF", "KeyC") ? 1 : 0) + pad.lift + pad.pitch, -1, 1);
    const pousse = clamp((key("KeyW") ? 1 : 0) - (key("KeyS") ? 1 : 0) + pad.throttle, -1, 1);
    const turbo = key("ShiftLeft", "ShiftRight") || pad.boost;
    const frein = key("Space") || pad.brake;
    // Souris ou doigt : main.js tourne le vaisseau, on reprend ici l'écart
    const gx = ship.yaw, gy = ship.pitch;
    ship.yaw = ship.pitch = 0;
    if (tourne || monte || pousse || gx || gy) indice = Math.max(indice, 1);

    if (frein) gaz = Math.max(0, gaz - dt * 1.6);
    else if (pousse) gaz = clamp(gaz + pousse * dt * 0.9, 0, 1.7);
    else if (turbo) gaz = Math.max(gaz, 1);
    ship.isBoosting = turbo;
    ship.throttle = gaz;
    ship.isBraking = frein && vitesse > 30;

    virage = lerp(virage, tourne, Math.min(1, dt * 4));
    const lacet = virage * 0.95 * dt + gx * 0.85;
    cap.applyAxisAngle(up, lacet);
    roulis = lerp(roulis, clamp(virage * 0.75 + (gx / Math.max(dt, 0.004)) * 0.28, -0.95, 0.95), Math.min(1, dt * 4.5));
    pente = clamp(pente + monte * 0.95 * dt + gy * 0.9, -1.15, 1.15);
    // Premières secondes : le nez suit le vide qui s'ouvre, jusqu'à ce que le pilote prenne la main
    if (monte || gy) plongeon = 0;
    else if (plongeon > 0) {
      plongeon -= dt;
      if (agl > 1100) pente = lerp(pente, -0.34, Math.min(1, dt * 0.55));
    }
    if (!monte && !gy) pente *= 1 - Math.min(1, dt * 0.42); // le nez revient doucement à l'horizon

    const but = croisiere() * gaz * (turbo ? 3.6 : 1);
    vitesse = lerp(vitesse, but, Math.min(1, dt * (frein ? 3 : 1.5)));

    // Suivi de terrain : on regarde devant, et le nez se lève avant l'obstacle
    repere();
    const altitude = Math.hypot(...P) - RAYON;
    const marge = 16 + Math.min(160, vitesse * 0.05);
    let besoin = -9;
    for (const s of [0.5, 1.2, 2.4, 4]) {
      const loin = Math.max(25, vitesse * s);
      const h = solSous(P[0] + cap.x * loin, P[1] + cap.y * loin, P[2] + cap.z * loin) + marge;
      // Le sol s'incurve : 1 m de moins tous les 2,6 km
      besoin = Math.max(besoin, Math.atan2(h - altitude - (loin * loin) / (2 * RAYON), loin));
    }
    if (besoin > pente) pente = lerp(pente, Math.min(besoin, 1.2), Math.min(1, dt * 3.2));
    repere();
    const pas = vitesse * dt;
    const old = [...P];
    for (let k = 0; k < 3; k++) P[k] += avant.getComponent(k) * pas;
    const r = direction(...P);
    sol = terrain.relief.sous(d3);
    const min = RAYON + sol + 9;
    if (r < min) for (let k = 0; k < 3; k++) P[k] *= (r + (min - r) * Math.min(1, dt * 9)) / r;
    for (let k = 0; k < 3; k++) moved[k] = P[k] - old[k];
    agl = repere() - sol;
    secousse = calme ? 0 : smoothstep(vitesse, 300, 2500) * (1 - smoothstep(agl, 60, 900)) * 0.1 + (turbo ? 0.05 : 0);
    if (agl + sol > PLAFOND) quitter();
  }

  // --- Coucou ! ---
  const pres = () => {
    let best = null, near = Infinity;
    robots.forEach((r) => {
      const far = Math.hypot(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]);
      r.loin = far;
      if (far < near) { near = far; best = r; }
    });
    return best;
  };

  function coucou(robot) {
    hote = { robot, temps: 0, depart: [...P], mots: Math.floor(Math.random() * robot.fiche.mots.length), dit: false };
    fete = tampon = false;
    phase = "coucou";
    cible = null;
    ship.keys.clear();
    gaz = 0;
    fermerMenu();
    ui.classList.add("rencontre");
    const f = robot.fiche;
    $(".sv-fiche h3").textContent = f.nom;
    $(".sv-fiche small").textContent = `${f.lieu} · ${f.etat}`;
    $(".sv-fiche p").textContent = f.fait;
    // Le vaisseau se place derrière lui, dans le champ
    const s = robot.regard, side = new THREE.Vector3().crossVectors(s, robot.up);
    hote.place = [0, 1, 2].map((k) => robot.at[k] + s.getComponent(k) * 46 + side.getComponent(k) * 19 + robot.up.getComponent(k) * 17);
    hote.cap = s.clone().multiplyScalar(-1).addScaledVector(side, 0.35).normalize();
    effets.oublier();
    sound.tone(520, 780, 0.16, 0.12, "triangle");
    sound.tone(780, 1040, 0.2, 0.12, "triangle", 0.18);
  }

  function parler() {
    const f = hote.robot.fiche;
    hote.dit = true;
    const el = $(".sv-bulle");
    el.textContent = f.mots[hote.mots++ % f.mots.length];
    el.classList.add("on");
    // Sa voix : quelques bips, plus aigus chez les petits
    const aigu = { petit: 1500, moyen: 1050, grand: 760 }[f.forme] || 900;
    for (let i = 0; i < 9; i++) {
      const a = aigu * (0.75 + Math.random() * 0.8);
      sound.tone(a, a * (0.7 + Math.random() * 0.7), 0.09 + Math.random() * 0.08, 0.1, i % 3 ? "square" : "triangle", i * 0.13);
    }
  }

  function saluer(dt) {
    const H = hote, r = H.robot;
    H.temps += dt;
    const k = smoothstep(H.temps, 0, 2.6);
    const old = [...P];
    for (let i = 0; i < 3; i++) P[i] = lerp(H.depart[i], H.place[i], k);
    const min = RAYON + solSous(...P) + 10, d = Math.hypot(...P);
    if (d < min) for (let i = 0; i < 3; i++) P[i] *= min / d;
    for (let i = 0; i < 3; i++) moved[i] = P[i] - old[i];
    cap.lerp(H.cap, Math.min(1, dt * 2)).normalize();
    pente = lerp(pente, -0.1, Math.min(1, dt * 2));
    virage = 0;
    // Le vaisseau balance les ailes : c'est son coucou
    const wave = smoothstep(H.temps, 2.2, 3) * (1 - smoothstep(H.temps, 6.5, 8));
    roulis = lerp(roulis, Math.sin(H.temps * 4.4) * 0.5 * wave, Math.min(1, dt * 8));
    vitesse = 0;
    agl = repere() - solSous(...P);
    secousse = 0;
    if (r.eveil > 0.9 && H.temps > 2.9 && !H.dit) parler();
    if (H.dit && !fete && H.temps > 3.4) {
      fete = true;
      v.set(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]).addScaledVector(r.up, r.fiche.plein * 1.2);
      effets.feter(v, r.up);
      sound.noise(2500, 300, 0.35, 0.28);
      sound.tone(660, 1320, 0.22, 0.14, "triangle", 0.05);
      sound.tone(990, 1980, 0.3, 0.12, "triangle", 0.2);
      navigator.vibrate?.(60);
      if (!tampon) { tampon = true; stamp(r.fiche.id); }
    }
  }

  function repartir() {
    if (phase !== "coucou") return;
    ui.classList.remove("rencontre");
    $(".sv-bulle").classList.remove("on");
    phase = "vol";
    gaz = 1;
    vitesse = 20;
    pente = 0.16;
    ship.yaw = ship.pitch = 0;
    hote = null;
    poserCamera(0, true);
  }

  // --- Caméra, lumière, affichage ---
  const fovDe = (x) => (camera.aspect < 1 ? x + 10 : x);
  function poserCamera(dt, net = false) {
    base.makeBasis(droite, w.crossVectors(droite, avant), v.copy(avant).negate());
    pose.setFromRotationMatrix(base);
    ship.group.position.set(0, 0, 0);
    ship.group.quaternion.copy(pose);
    ship.visualGroup.rotation.set(0, 0, roulis);
    ship.visualGroup.position.y = Math.sin(clock * 2.1) * 0.12;
    if (phase === "coucou") {
      const r = hote.robot, f = r.fiche;
      const tour = Math.sin(hote.temps * 0.22) * 0.16;
      v.copy(r.regard).negate().applyAxisAngle(r.up, tour);
      const recul = f.recul * (camera.aspect < 1 ? 1.45 : 1);
      const pos = [0, 1, 2].map((k) => r.at[k] + v.getComponent(k) * recul);
      const h = Math.max(RAYON + solSous(...pos) + Math.max(0.35, f.plein * 0.62), Math.hypot(...r.at) + f.plein * 0.55);
      camera.position.set(d3[0] * h - P[0], d3[1] * h - P[1], d3[2] * h - P[2]);
      camera.up.copy(r.up);
      w.set(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]).addScaledVector(r.up, f.plein * (camera.aspect < 1 ? 0.95 : 1.15));
      // La fiche occupe la droite de l'écran : on laisse le robot à gauche
      if (camera.aspect > 1) w.addScaledVector(v.crossVectors(r.regard, r.up), recul * 0.27);
      camera.lookAt(w);
      camera.fov = fovDe(46);
      camera.near = 0.2;
      retard.copy(pose);
    } else {
      retard.slerp(pose, net ? 1 : 1 - Math.exp(-dt * 4.2));
      ship.visualGroup.visible = !interieur;
      const pull = ship.isBoosting && phase === "vol" ? 7 : 0;
      if (interieur) v.set(0, 1.6, -3.5); else v.set(0, 9.2, 35 + pull);
      camera.position.copy(v.applyQuaternion(retard));
      const g = solSous(P[0] + camera.position.x, P[1] + camera.position.y, P[2] + camera.position.z);
      const r = Math.hypot(P[0] + camera.position.x, P[1] + camera.position.y, P[2] + camera.position.z) - RAYON;
      if (r < g + 3.5) camera.position.addScaledVector(up, g + 3.5 - r);
      camera.up.copy(up).addScaledVector(droite, interieur ? -Math.sin(roulis) * 0.9 : -roulis * 0.16);
      v.set(0, interieur ? 1.6 : 2.2, -46).applyQuaternion(interieur ? pose : retard);
      camera.lookAt(v);
      const but = fovDe(58 + (ship.isBoosting && phase === "vol" ? 14 : 0) + (interieur ? 8 : 0));
      camera.fov = net ? but : lerp(camera.fov, but, Math.min(1, dt * 3));
      camera.near = agl > 20000 ? 8 : 1;
    }
    if (secousse) {
      camera.rotateX(Math.sin(clock * 71) * secousse * 0.02);
      camera.rotateY(Math.sin(clock * 57 + 1) * secousse * 0.02);
    }
    renderer.getSize(taille);
    camera.aspect = taille.x / taille.y;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  const taille = new THREE.Vector2();

  function eclairer(dt) {
    const but = [jourH, 3.2, -14][heure];
    soleilH = lerp(soleilH, but, Math.min(1, dt * 1.3));
    soir = lerp(soir, heure ? 1 : 0, Math.min(1, dt * 1.3));
    if (soleilBut !== null) {
      const ecart = ((((soleilBut - soleilA) % 360) + 540) % 360) - 180;
      soleilA += ecart * Math.min(1, dt * 1.6);
      if (Math.abs(ecart) < 0.2) soleilBut = null;
    }
    const a = degToRad(soleilH);
    const sun = terrain.air.uSun.value;
    sun.copy(versCap(soleilA, v)).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).normalize();
    terrain.air.uSoir.value = soir;
    const jour = smoothstep(soleilH, -6, 8);
    const U = terrain.uniforms;
    U.uShip.value.copy(camera.position).negate();
    U.uShipSize.value = interieur && phase !== "coucou" ? 0.01 : 7.5;
    U.uNose.value.copy(avant).addScaledVector(up, -0.16).normalize();
    U.uLamp.value = (1 - jour) * 1.6;
    sunLight.position.copy(sun).multiplyScalar(100);
    sunLight.color.setRGB(1, lerp(0.88, 0.76, soir), lerp(0.74, 0.68, soir));
    sunLight.intensity = 2.5 * smoothstep(soleilH, -1, 6);
    hemi.position.copy(up);
    hemi.color.setRGB(0.95, lerp(0.72, 0.66, soir), lerp(0.55, 0.72, soir));
    hemi.intensity = 0.3 + 1.15 * jour;
    poussiere.setRGB(0.62, 0.35, 0.2).multiplyScalar(0.06 + 0.94 * jour);
    const haut = 1 - Math.exp(-Math.max(0, agl + sol) / 30000);
    effets.ciel(camera, clamp(Math.max(1 - smoothstep(soleilH, -8, 1), haut ** 3), 0, 1), renderer.getPixelRatio());
    // La Terre, étoile du soir
    const nuit = 1 - smoothstep(soleilH, -6, 1);
    v.copy(versCap(soleilA + 14, v)).multiplyScalar(Math.cos(0.3)).addScaledVector(up, Math.sin(0.3));
    effets.earth.position.copy(camera.position).addScaledVector(v, 4e6);
    effets.earth.material.opacity = nuit;
    effets.earth.visible = nuit > 0.02;
  }

  const nombre = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
  const nombre1 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
  const metres = (m) => (m < 1000 ? `${nombre.format(m < 100 ? m : Math.round(m / 10) * 10)} m` : `${(m < 20000 ? nombre1 : nombre).format(m / 1000)} km`);

  const balises = new Map();
  const nomsBalise = { terre: t("La Terre", "Earth") };
  function balise(id, x, y, text, on) {
    let el = balises.get(id);
    if (!on) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.tabIndex = -1;
      $(".sv-balises").append(el);
      balises.set(id, el);
    }
    el.hidden = false;
    ecrire(el, text);
    el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
  }
  const projeter = (p, loinMax = Infinity) => {
    w.copy(p).sub(camera.position);
    if (w.length() > loinMax) return null;
    w.copy(p).project(camera);
    if (w.z > 1 || Math.abs(w.x) > 1.05 || Math.abs(w.y) > 1.05) return null;
    return [(w.x * 0.5 + 0.5) * taille.x, (0.5 - w.y * 0.5) * taille.y];
  };

  let tic = 0, muet = false;
  function afficher(dt) {
    if (titreFin && clock > titreFin) { $(".sv-titre").classList.remove("on"); titreFin = 0; }
    const proche = pres();
    // Le robot visé, ou ceux qu'on pourrait voir
    robots.forEach((r) => {
      const at = phase === "vol" || phase === "descente" ? projeter(v.set(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]).addScaledVector(r.up, 4), 90000) : null;
      balise(r.fiche.id, at?.[0], at?.[1], `🤖 ${r.fiche.nom} · ${metres(r.loin)}`, !!at && r.loin > 30);
    });
    const terre = phase === "vol" && effets.earth.material.opacity > 0.6 ? projeter(v.copy(effets.earth.position)) : null;
    balise("terre", terre?.[0], terre?.[1], `🌍 ${nomsBalise.terre}`, !!terre);
    const button = $(".sv-coucou");
    const ok = phase === "vol" && proche.loin < 2200;
    if (button.hidden === ok) {
      button.hidden = !ok;
      if (ok) {
        button.textContent = t(`👋 Faire coucou à ${proche.fiche.nom}`, `👋 Wave to ${proche.fiche.nom}`);
        sound.tone(880, 1175, 0.18, 0.1, "triangle");
      }
    }
    if (phase === "coucou") {
      const r = hote.robot;
      const at = projeter(v.set(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]).addScaledVector(r.up, r.fiche.plein * (r.fiche.forme === "fixe" ? 1.6 : 1.72)));
      if (at) $(".sv-bulle").style.translate = `${Math.round(clamp(at[0], 150, taille.x - 150))}px ${Math.round(Math.max(130, at[1]))}px`;
    }
    if ((tic -= dt) > 0) return;
    tic = 0.12;
    ecrire(info("alt"), metres(Math.max(0, agl)));
    ecrire(info("vitesse"), vitesse < 1500 ? `${nombre.format(Math.round((vitesse * 3.6) / 10) * 10)} km/h` : `${nombre1.format(vitesse / 1000)} km/s`);
    direction(...P);
    const ici = LIEUX.find((l) => Math.acos(clamp(l.d[0] * d3[0] + l.d[1] * d3[1] + l.d[2] * d3[2], -1, 1)) * (RAYON / 1000) < l.km);
    const la = latitude(d3), lo = longitude(d3);
    const nom = ici?.nom || `${nombre1.format(Math.abs(la))}° ${la >= 0 ? "N" : "S"} · ${nombre1.format(lo)}° E`;
    ecrire(info("lieu"), nom);
    if (ici && nom !== dernierLieu && phase === "vol") {
      if (dernierLieu && !titreFin) titre(nom, "", 3.2);
      dernierLieu = nom;
    }
    if (indice === 1) { indice = 2; setTimeout(() => $(".sv-aide").classList.remove("on"), 2500); }
  }

  function aide() {
    if (indice) return;
    const el = $(".sv-aide");
    el.textContent = leger
      ? t("Glisse le doigt pour piloter : le vaisseau avance tout seul", "Drag your finger to steer: the ship flies on by itself")
      : t(`Souris ou flèches : piloter · ${touche("KeyW")} / ${touche("KeyS")} : vitesse · Maj : turbo · Espace : s'arrêter`, `Mouse or arrows: steer · ${touche("KeyW")} / ${touche("KeyS")}: speed · Shift: boost · Space: stop`);
    el.classList.add("on");
    setTimeout(() => el.classList.remove("on"), 12000);
  }

  // --- Boutons ---
  const menu = $(".sv-menu");
  const fermerMenu = () => { menu.hidden = true; $('[data-do="lieux"]').setAttribute("aria-expanded", "false"); };
  const entree = (id, icon, nom, detail) => `<button type="button" data-to="${id}"><b>${icon} ${nom}</b><small>${detail}</small></button>`;
  menu.innerHTML = `<h3>${t("Paysages", "Landscapes")}</h3>${SITES.map((s) => entree(s.id, "⛰️", s.nom, s.texte)).join("")}
    <h3>${t("Robots", "Robots")}</h3>${ROBOTS.map((r) => entree(r.id, "🤖", r.nom, `${r.lieu} · ${r.etat}`)).join("")}`;
  menu.addEventListener("click", (e) => { const b = e.target.closest("[data-to]"); if (b) bondir(b.dataset.to); });
  const montrerHeure = () => { $('[data-do="heure"]').innerHTML = `${HEURES[heure].icone} <span>${HEURES[heure].nom}</span>`; };
  montrerHeure();
  const changerHeure = () => {
    heure = (heure + 1) % 3;
    montrerHeure();
    // Le Soleil se couche devant le vaisseau, jamais dans son dos
    if (heure === 1 && phase !== "coucou") soleilBut = (Math.atan2(cap.dot(est), cap.dot(nord)) * 180) / Math.PI + 16;
  };
  const changerVue = () => { interieur = !interieur; };
  ui.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    b.blur();
    const what = b.dataset.do;
    if (b.classList.contains("sv-coucou")) { const r = pres(); if (r && phase === "vol") coucou(r); }
    else if (what === "lieux") { menu.hidden = !menu.hidden; b.setAttribute("aria-expanded", String(!menu.hidden)); }
    else if (what === "heure") changerHeure();
    else if (what === "vue") changerVue();
    else if (what === "quitter") quitter();
    else if (what === "encore" && hote) { hote.temps = 2.2; hote.dit = fete = false; hote.depart = [...P]; hote.place = [...P]; }
    else if (what === "repartir") repartir();
  });
  window.addEventListener("keydown", (e) => {
    if (!actif || phase === "charge" || e.repeat || e.ctrlKey || e.metaKey) return;
    if (e.code === "Escape") {
      if (!menu.hidden) fermerMenu();
      else if (phase === "coucou") repartir();
      else quitter();
    } else if (e.code === "Enter" && !e.target.closest?.("button")) {
      if (phase === "coucou") repartir();
      else { const r = phase === "vol" && pres(); if (r && r.loin < 2200) coucou(r); }
    } else if (e.code === "KeyV") changerVue();
    else if (e.code === "KeyN") changerHeure();
  });

  return {
    get active() { return actif; },
    entrer,
    quitter,
    update(dt) {
      if (!scene) { composer.render(); return; }
      clock += dt;
      ship.clock += dt;
      if (phase === "descente") avancerDescente(dt);
      else if (phase === "vol") piloter(dt);
      else if (phase === "coucou") saluer(dt);
      else { moved.fill(0); repere(); }
      if (!scene) return; // sorti par le haut pendant cette image
      poserCamera(dt);
      eclairer(dt);
      ship._animateThrusters(phase === "coucou" ? 0.35 : 0.5 + gaz * 0.5 + (ship.isBoosting ? 0.7 : 0), ship.isBoosting && phase === "vol");
      robots.forEach((r) => {
        r.group.position.set(r.at[0] - P[0], r.at[1] - P[1], r.at[2] - P[2]);
        r.group.visible = Math.hypot(r.group.position.x, r.group.position.y, r.group.position.z) < 9000;
        r.pierres.visible = r.group.visible && phase === "coucou";
        r.pierres.position.copy(r.group.position);
        if (!r.group.visible) return;
        r.group.updateMatrixWorld();
        const lui = phase === "coucou" && hote.robot === r;
        r.eveil = r.update(dt, lui && hote.temps > 0.8, lui ? r.group.worldToLocal(v.copy(camera.position)) : null);
      });
      const bas = agl < 900;
      effets.echelle(taille.y * renderer.getPixelRatio(), camera.fov);
      effets.semer(P, agl, robots.map((r) => r.at));
      effets.souffler(dt, moved, {
        ground: w.copy(up).multiplyScalar(-Math.max(0, agl - 1.5)), right: droite, up, forward: avant, speed: vitesse, tint: poussiere,
        force: phase === "coucou" ? 0.25 : bas ? 1 - smoothstep(agl, 22, 85) : 0,
      });
      effets.tomber(dt, moved);
      effets.defiler(moved, camera, v.set(moved[0], moved[1], moved[2]).multiplyScalar(0.9).clampLength(0, 15), phase === "coucou" ? 0.12 : 0.2 * (1 - smoothstep(agl, 300, 2600)) * (0.15 + 0.85 * smoothstep(soleilH, -6, 8)));
      effets.tournoyer(dt, P, cap, droite, agl, poussiere);
      terrain.update(P, camera, dt);
      afficher(dt);
      ctx.audio.updateFlight({
        speed: clamp(vitesse / croisiere() / 2, 0, 1), throttle: phase === "coucou" ? 0 : gaz > 0.1 ? 1 : 0, braking: false, warp: null, warpT: 0,
        boosting: ship.isBoosting && phase === "vol", near: null, turbulence: clamp(secousse * 2 + 0.08, 0, 1), alarm: 0, presence: phase === "coucou" ? 0.35 : 1,
      });
      const bloom = composer.passes[1];
      if (bloom) bloom.strength = 0.26;
      if (!muet) composer.render();
    },
    /** Pour les captures et les essais. */
    muet(f) { muet = true; f(); muet = false; },
    debug: () => ({ phase, agl, vitesse, manque: terrain?.manque, P: [...P], pente, tris: renderer.info.render.triangles }),
  };
}
