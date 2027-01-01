/**
 * Voyages commentés (data/voyages.json) : le pilote automatique emmène le vaisseau d'arrêt en arrêt, une voix
 * raconte, la caméra tourne autour de chaque lieu et les photos défilent. Choix par le bouton 🎧, ou lien direct
 * ?voyage=saturne (?voyage=saturne:titan pour partir vers un arrêt précis).
 *
 * La voix est le fichier audio/voyages/<langue>/<voyage>-<arrêt>.mp3 ; tant qu'il manque, la synthèse vocale du
 * navigateur le remplace, et à défaut de voix les sous-titres avancent au rythme de la lecture.
 * Rien ne se télécharge avant le départ ; ensuite, seulement l'arrêt suivant.
 */
import * as THREE from "three";
import { LANG, t, bodyName } from "./i18n.js";
import { settings, save } from "./Settings.js";
import { UA } from "./Echelle.js";
import { createDecor } from "./Decors.js";
import { planRoute, spline } from "./Trajet.js";
import { makeRockField } from "./Rochers.js";
import { setupCroisiere } from "./Croisiere.js";
import { createKuiperBody } from "./Kuiper.js";

const SLOW = { route: 1 / 60, arret: 1 / 400 }; // le temps ralentit : Encelade boucle son orbite en 33 s à x1
const UP = new THREE.Vector3(0, 1, 0);
const BELT = /^(kuiper|pluto)/; // arrêts entourés de petits corps
const { clamp, lerp, smoothstep, degToRad } = THREE.MathUtils;
const ease = (x) => x * x * (3 - 2 * x);
const NOMS = { haumea: ["Hauméa", "Haumea"], makemake: ["Makémaké", "Makemake"], eris: ["Éris", "Eris"], arrokoth: ["Arrokoth", "Arrokoth"] };

/** La voix d'un passage : progress (0 à 1) pilote sous-titres, caméra et photos. */
function createNarration(segment, muted, recorded) {
  const text = segment.texte[LANG];
  const sentences = text.match(/[^.!?]+[.!?]+/g).map((s) => s.trim());
  const length = sentences.reduce((n, s) => n + s.length, 0);
  const starts = sentences.map((_, i) => sentences.slice(0, i).reduce((n, s) => n + s.length, 0) / length);
  const reading = length / 15; // secondes, au rythme d'une lecture posée
  let elapsed = 0;
  let spoken = 0; // synthèse vocale : phrases terminées
  let inSentence = 0;
  let mode = "silent";
  let paused = false;
  let stopped = false;
  const audio = new Audio();
  audio.preload = "auto";

  const voice = () => window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith(LANG));
  const speak = () => {
    if (stopped || mode !== "speech" || spoken >= sentences.length) return;
    const say = new SpeechSynthesisUtterance(sentences[spoken]);
    say.voice = voice();
    say.lang = say.voice.lang;
    say.rate = 0.98;
    say.onend = () => { if (!stopped && !paused) { spoken += 1; inSentence = 0; speak(); } };
    say.onerror = (e) => { if (!["interrupted", "canceled"].includes(e.error)) mode = "silent"; };
    speechSynthesis.speak(say);
  };
  const fallback = () => {
    if (stopped) return;
    mode = !muted && voice() ? "speech" : "silent";
    speak();
  };
  if (muted) mode = "silent";
  else if (!recorded) fallback();
  else {
    mode = "file";
    audio.src = `audio/voyages/${LANG}/${segment.id}.mp3`;
    audio.addEventListener("error", fallback, { once: true });
    audio.play().catch((e) => { if (mode === "file" && e.name === "NotAllowedError") fallback(); });
  }

  return {
    sentences,
    update(dt) {
      if (paused) return;
      if (mode === "silent") elapsed += dt;
      if (mode === "speech") inSentence += dt;
    },
    get progress() {
      if (mode === "file") return audio.duration ? Math.min(1, audio.currentTime / audio.duration) : 0;
      if (mode === "speech") {
        if (spoken >= sentences.length) return 1;
        const end = starts[spoken + 1] ?? 1;
        return Math.min(starts[spoken] + (inSentence * 15) / length, end - 0.001);
      }
      return Math.min(1, elapsed / reading);
    },
    get done() { return mode === "file" ? audio.ended : this.progress >= 1; },
    get sentence() {
      const at = this.progress;
      return sentences[Math.max(0, starts.findLastIndex((s) => s <= at + 1e-6))];
    },
    pause(value) {
      paused = value;
      if (mode === "file") value ? audio.pause() : audio.play().catch(() => {});
      // La reprise au milieu d'une phrase est capricieuse selon les navigateurs : on la redit
      if (mode === "speech") {
        speechSynthesis.cancel();
        if (!value) { inSentence = 0; setTimeout(speak, 50); }
      }
    },
    stop() {
      stopped = true;
      audio.pause();
      if (mode === "speech") speechSynthesis.cancel();
    },
  };
}

export function setupVoyage({ scene, camera, ship, planets, distractions, sound, prepare, restore, onFinish }) {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-voyage";
  button.innerHTML = `🎧 <span>${t("Voyages", "Journeys")}</span>`;
  button.title = t("Voyages commentés", "Guided journeys");
  button.setAttribute("aria-label", button.title);
  document.getElementById("explore-bar").prepend(button);

  const root = document.createElement("div");
  root.id = "voyage";
  root.className = "hidden";
  const icon = (what, label, sign) => `<button type="button" class="card-action" data-do="${what}" title="${label}" aria-label="${label}">${sign}</button>`;
  root.innerHTML = `
    <div class="voyage-start" role="dialog" aria-label="${button.title}"></div>
    <div class="voyage-title hidden"><h2></h2><p></p></div>
    <figure class="voyage-photo hidden"><img alt=""><figcaption><span></span><small></small></figcaption></figure>
    <p class="voyage-text" aria-live="off"></p>
    <div class="voyage-bar"><ol class="voyage-steps"></ol>
      ${icon("prev", t("Arrêt précédent", "Previous stop"), "⏮")}
      <button type="button" class="card-action" data-do="pause"></button>
      ${icon("next", t("Arrêt suivant", "Next stop"), "⏭")}
      ${icon("text", t("Sous-titres", "Subtitles"), "💬")}
      <button type="button" class="card-action" data-do="more" hidden>🎧 ${t("Autre voyage", "Another journey")}</button>
      <button type="button" class="card-action" data-do="quit">${t("Quitter", "Leave")} ✕</button></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const photo = $(".voyage-photo");
  const image = photo.querySelector("img");
  const card = $(".voyage-title");
  const steps = $(".voyage-steps");

  let catalogue = null;
  let trip = null;
  let paused = false;
  const corps = new Map(); // astres déjà préparés, gardés d'un voyage à l'autre
  const center = new THREE.Vector3();
  const home = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const sunward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const north = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const offset = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  const load = async () => (catalogue ||= await fetch("data/voyages.json").then((r) => r.json()));
  const nameOf = (stop) => stop.nom?.[LANG] || NOMS[stop.corps.split(":")[1]]?.[LANG === "en" ? 1 : 0] || bodyName(stop.corps.split(":").at(-1));

  /** L'astre d'un arrêt : "jupiter", "saturn:mimas" ou "kuiper:eris". */
  function bodyOf(stop) {
    const key = stop.corps;
    if (corps.has(key)) return Object.assign(corps.get(key), { stop: stop.id });
    const [parent, child] = stop.corps.split(":");
    let body;
    if (parent === "kuiper") {
      body = createKuiperBody(child, scene);
      body.decor = createDecor(body);
    } else {
      const planet = planets().find((p) => p.data.name === parent);
      const satellite = child && planet.satellites.find((s) => s.data.name === child);
      planet.loadAll();
      // Charon se voit depuis Pluton : sa carte fine se prépare tout de suite
      if (stop.corps === "pluto") planet.wake().then(() => bodyOf({ id: "charon", corps: "pluto:charon" }));
      body = satellite
        ? { name: child, mesh: satellite.mesh, surface: satellite.mesh, radius: satellite.radius, planet, satellite }
        : { name: parent, mesh: planet.mesh, surface: planet.surfaceMesh, radius: planet.visualRadius, planet };
      body.stop = stop.id;
      // La carte légère d'une lune, arrivée après la grande, la remplacerait
      if (satellite) planet.wake().then(() => { body.decor = createDecor(body); });
      else body.decor = createDecor(body);
    }
    corps.set(key, body);
    return body;
  }

  const localDir = (u, lat, out) => {
    const phi = u * Math.PI * 2;
    const c = Math.cos(degToRad(lat));
    return out.set(-Math.cos(phi) * c, Math.sin(degToRad(lat)), Math.sin(phi) * c);
  };

  /**
   * Direction d'un point de vue. Deux écritures : azimut et hauteur, comptés depuis le Soleil (autour de l'axe
   * de l'astre si l'arrêt dit "axe") ; ou u et lat, à la verticale d'un point de la carte.
   */
  function directionOf(view, body, stop, out) {
    if (view.derriere !== undefined && body.satellite) {
      // Depuis l'autre côté de la lune : la planète apparaît derrière elle, un peu de biais
      out.copy(center).sub(home).normalize();
      out.applyAxisAngle(axis, degToRad(view.derriere));
      return out.addScaledVector(axis, Math.tan(degToRad(view.hauteur || 0))).normalize();
    }
    if (view.u !== undefined) return localDir(view.u, view.lat || 0, out).applyQuaternion(body.surface.getWorldQuaternion(quat));
    north.copy(stop.axe ? axis : UP);
    sunward.copy(center).negate().normalize();
    // Le plan de référence passe par le Soleil (certains mondes sont loin au-dessus ou au-dessous des planètes) ;
    // autour des anneaux, c'est celui de l'équateur
    if (stop.axe) sunward.addScaledVector(north, -sunward.dot(north)).normalize();
    else north.addScaledVector(sunward, -north.dot(sunward)).normalize();
    side.crossVectors(north, sunward);
    const a = degToRad(view.azimut);
    const h = degToRad(view.hauteur || 0);
    return out.copy(sunward).multiplyScalar(Math.cos(a) * Math.cos(h)).addScaledVector(side, Math.sin(a) * Math.cos(h)).addScaledVector(north, Math.sin(h));
  }

  /** Place de la caméra (offset, depuis le centre de l'astre) et point regardé (aim) à un moment de l'arrêt. */
  function viewAt(stop, body, at) {
    // Écran vertical : on recule pour garder l'astre entier, sauf en rase-mottes
    const narrow = clamp(1.1 / camera.aspect, 1, 2.1);
    const keys = stop.vues.map((v) => {
      directionOf(v, body, stop, v1);
      v2.set(0, 0, 0);
      if (v.cible) directionOf(v.cible, body, stop, v2).multiplyScalar(v.cible.distance);
      return [Math.log(v.distance * (v.pres ? 1 : narrow)), v1.x, v1.y, v1.z, v2.x, v2.y, v2.z];
    });
    // Une seule courbe d'un bout à l'autre : la caméra ne s'arrête plus à chaque point de vue
    const [far, x, y, z, cx, cy, cz] = spline(stop.vues.map((v) => v.at), keys, at, sample);
    offset.set(x, y, z).normalize().multiplyScalar(Math.exp(far) * body.radius);
    aim.set(cx, cy, cz).multiplyScalar(body.radius);
  }

  function locate(body) {
    body.mesh.getWorldPosition(center);
    axis.copy(UP).applyQuaternion((body.satellite ? body.planet.mesh : body.mesh).getWorldQuaternion(quat));
    if (body.planet) body.planet.mesh.getWorldPosition(home);
  }

  /**
   * Tourne l'astre pour l'arrêt. Une planète pivote sur son axe ; une lune, qui montre toujours la même face,
   * avance sur son orbite : le lieu décrit (face) est au soleil, sinon la planète est éclairée derrière elle.
   */
  function orient(stop, body) {
    const { face } = stop;
    const { satellite } = body;
    if (!satellite && !face) return;
    const node = satellite ? satellite.pivot : body.surface;
    let best = node.rotation.y;
    let score = -Infinity;
    for (let i = 0; i < 180; i++) {
      node.rotation.y = (i / 180) * Math.PI * 2;
      locate(body);
      let value;
      if (face) {
        localDir(face.u, face.lat || 0, v1).applyQuaternion(body.surface.getWorldQuaternion(quat));
        value = v1.dot(directionOf({ azimut: face.azimut, hauteur: 0 }, body, {}, v2));
      } else value = -Math.abs(v1.copy(center).sub(home).normalize().dot(v2.copy(home).negate().normalize()) - 0.55);
      if (value > score) { score = value; best = node.rotation.y; }
    }
    node.rotation.y = best;
    if (satellite) satellite.angle = best;
    node.updateWorldMatrix(true, true);
    locate(body);
  }

  /** L'astre visité et ses voisins, que les petits corps ne doivent pas toucher. */
  function worldsAround(body) {
    body.worlds ||= (body.planet
      ? [{ mesh: body.planet.mesh, radius: body.planet.visualRadius }, ...body.planet.satellites]
      : [body, ...(body.moons || [])]
    ).map(({ mesh, radius }) => ({ mesh, radius, position: new THREE.Vector3() }));
    body.worlds.forEach((w) => w.mesh.getWorldPosition(w.position));
    return body.worlds;
  }

  // Ni lignes d'orbite ni ceintures de points à l'image, et moins de lumière d'ambiance pour de vraies ombres
  function stage() {
    const hidden = [];
    const lights = [];
    scene.traverse((o) => {
      if ((o.isLine || (o.isPoints && o.parent === scene)) && o.visible && o !== ship.engineTrail) hidden.push(o);
      if (o.isAmbientLight || o.isHemisphereLight) lights.push([o, o.intensity]), (o.intensity *= 0.3);
    });
    const others = distractions().filter((o) => o?.visible);
    others.forEach((o) => (o.visible = false));
    return {
      // Vue de très loin, la ceinture d'astéroïdes ne serait qu'une tache blanche autour du Soleil
      map: (yes) => hidden.forEach((o) => (o.visible = yes && !(o.name === "astéroïdes" && trip.data.depuis?.[1] > 10))),
      end: () => {
        others.forEach((o) => (o.visible = true));
        hidden.forEach((o) => (o.visible = true));
        lights.forEach(([o, value]) => (o.intensity = value));
      },
    };
  }

  // Une même voix d'un bout à l'autre : un voyage n'est annoncé dans "voix" que lorsqu'il est complet
  const sample = [];
  const recorded = () => Boolean(catalogue.voix[LANG]?.includes(trip.id));

  function narrate(segment) {
    trip.narration?.stop();
    trip.narration = segment ? createNarration(segment, !sound.audible(), recorded()) : null;
    trip.narration?.pause(paused);
  }

  // Photos d'archives de la NASA ; certaines n'existent pas dans toutes les tailles
  const TAILLES = ["medium", "orig", "small"];
  const photoUrl = (entry, size) => `https://images-assets.nasa.gov/image/${entry.id}/${entry.id}~${TAILLES[size]}.jpg`;
  let photoSize = 0;
  image.onload = () => photo.classList.remove("hidden");
  image.onerror = () => {
    photo.classList.add("hidden");
    if (trip?.shown && ++photoSize < TAILLES.length) image.src = photoUrl(trip.shown, photoSize);
  };
  function showPhoto(entry) {
    if (trip.shown === entry) return;
    trip.shown = entry;
    photo.classList.add("hidden");
    if (!entry) return;
    photo.querySelector("span").textContent = entry[LANG];
    photo.querySelector("small").textContent = entry.credit;
    image.alt = entry[LANG];
    photoSize = 0;
    image.src = photoUrl(entry, 0);
  }

  function showTitle(title, text) {
    card.classList.toggle("hidden", !title);
    if (!title) return;
    card.querySelector("h2").textContent = title;
    card.querySelector("p").textContent = text || "";
  }

  function markSteps() {
    [...steps.children].forEach((li, i) => {
      li.classList.toggle("done", i < trip.index);
      li.classList.toggle("now", i === trip.index);
    });
  }

  /** Départ vers l'arrêt numéro index. first : premier trajet du voyage, raconté. */
  function travel(index, first = false) {
    const stop = trip.data.arrets[index];
    const from = trip.body;
    trip.index = index;
    trip.stop = stop;
    trip.body = bodyOf(stop);
    trip.from = from && from.mesh !== trip.body.mesh ? from : null;
    trip.phase = "route";
    trip.time = 0;
    trip.first = first;
    trip.duration = first ? trip.data.croisiere : 13;
    trip.ready = false;
    if (trip.old && trip.old.mesh !== trip.body.mesh) trip.old.decor?.show(false);
    trip.old = from;
    trip.shownDecor = false;
    scene.updateMatrixWorld();
    locate(trip.body);
    if (first || trip.body.mesh !== from?.mesh) orient(stop, trip.body);
    showPhoto(null);
    ending(false);
    if (first) {
      viewAt(stop, trip.body, 0);
      const wide = trip.data.depuis;
      if (wide) camera.position.set(...wide).multiplyScalar(UA);
      else camera.position.copy(offset).multiplyScalar(trip.body.satellite ? 14 : 5).addScaledVector(UP, offset.length() * 3).add(center);
      camera.up.copy(UP);
      camera.lookAt(wide ? v1.set(0, 0, 0) : center);
      trip.map = Boolean(wide);
      trip.stage.map(trip.map);
    } else {
      trip.map = false;
      trip.stage.map(false);
    }
    trip.start = camera.position.clone().sub(center);
    trip.look = camera.quaternion.clone();
    trip.lift = camera.up.clone();
    plan();
    narrate(first ? { id: `${trip.id}-depart`, texte: trip.data.depart } : null);
    showTitle(first ? trip.data.titre[LANG] : `${t("Cap sur", "Next stop:")} ${nameOf(stop)}`, first ? trip.data.sous[LANG] : "");
    markSteps();
  }

  /** Le trajet, calculé au départ : il contourne l'astre quitté, la planète voisine et le Soleil. */
  function plan() {
    const { body, stop, start } = trip;
    viewAt(stop, body, 0);
    const near = offset.length();
    const far = start.length();
    const to = offset.clone().divideScalar(near);
    const dir = start.clone().divideScalar(far);
    const swing = new THREE.Quaternion().setFromUnitVectors(dir, to);
    // La distance diminue en proportion : l'astre grossit d'un bout à l'autre du trajet
    const base = (m, out) => out.copy(dir)
      .applyQuaternion(quat.identity().slerp(swing, ease(smoothstep(m, 0.3, 1))))
      .multiplyScalar(far * Math.pow(near / far, ease(m)));
    const obstacles = [];
    const shun = (mesh, r) => obstacles.push({ c: mesh.getWorldPosition(new THREE.Vector3()).sub(center), r });
    const around = (planet) => planet.visualRadius * (planet.data.features?.rings ? 2.5 : 1.7);
    obstacles.push({ c: new THREE.Vector3(), r: body.radius * 1.6 });
    if (trip.from) {
      shun(trip.from.mesh, trip.from.radius * 1.8);
      if (trip.from.planet) shun(trip.from.planet.mesh, around(trip.from.planet));
    }
    if (body.planet) shun(body.planet.mesh, around(body.planet));
    if (stop.corps !== "sun") shun(planets()[0].mesh, planets()[0].visualRadius * 2.2);
    trip.path = planRoute(base, obstacles);
  }

  function arrive() {
    const { stop, data, index } = trip;
    trip.phase = "arret";
    trip.time = 0;
    trip.map = false;
    trip.stage.map(false);
    narrate({ id: `${trip.id}-${stop.id}`, texte: stop.texte });
    showTitle(nameOf(stop), stop.repere?.[LANG]);
    // Pendant qu'on regarde, l'arrêt suivant se prépare
    const next = data.arrets[index + 1];
    if (next) {
      setTimeout(() => trip && bodyOf(next), 4000);
      if (recorded() && sound.audible()) fetch(`audio/voyages/${LANG}/${trip.id}-${next.id}.mp3`).catch(() => {});
    }
  }

  function setPaused(value) {
    paused = value;
    trip?.narration?.pause(value);
    $('[data-do="pause"]').textContent = value ? `▶ ${t("Reprendre", "Resume")}` : `⏸ ${t("Pause", "Pause")}`;
  }

  function ending(over) {
    trip.over = over;
    $('[data-do="more"]').hidden = !over;
    $('[data-do="pause"]').hidden = $('[data-do="next"]').hidden = over;
    $(".voyage-bar [data-do=quit]").textContent = over ? t("Terminer", "Finish") : `${t("Quitter", "Leave")} ✕`;
  }

  const showText = () => {
    const off = settings.sousTitres === false;
    root.classList.toggle("no-text", off);
    $('[data-do="text"]').setAttribute("aria-pressed", String(!off));
  };

  function go(id, stopId) {
    const data = catalogue.voyages[id];
    if (!data || trip) return;
    prepare();
    sound.unlock();
    trip = { id, data, stage: stage(), shown: null, shift: 0 };
    root.classList.remove("hidden");
    root.classList.add("running");
    steps.innerHTML = data.arrets.map((stop, i) => `<li><button type="button" data-stop="${i}" title="${nameOf(stop)}" aria-label="${nameOf(stop)}"></button></li>`).join("");
    showText();
    setPaused(false);
    if (data.arrets.some((s) => BELT.test(s.corps))) rocks.userData.prepare();
    sound.duck(true);
    cruise.start(sound.audible());
    travel(Math.max(0, data.arrets.findIndex((s) => s.id === stopId)), true);
  }

  function quit() {
    root.classList.add("hidden");
    root.classList.remove("running");
    if (!trip) return;
    trip.narration?.stop();
    trip.stage.end();
    cruise.stop();
    scene.remove(rocks);
    trip.body.decor?.show(false);
    trip.old?.decor?.show(false);
    camera.clearViewOffset();
    showPhoto(null);
    showTitle(null);
    sound.duck(false);
    ship.group.visible = ship.engineTrail.visible = true;
    // Le vaisseau reste là où le voyage l'a mené, tourné vers l'astre
    trip.body.mesh.getWorldPosition(center);
    if (trip.body.stop === "anneaux") camera.position.sub(center).setLength(trip.body.radius * 5).add(center);
    restore(camera.position, center);
    const { id, finished } = trip;
    trip = null;
    if (finished) onFinish?.(id); // le tampon du carnet s'annonce une fois le tableau de bord revenu
  }

  function jump(index) {
    if (index < 0 || index >= trip.data.arrets.length) return;
    setPaused(false);
    travel(index);
    trip.duration = 8;
  }

  /** Choix du voyage. Un seul s'il vient d'un lien direct. */
  async function choose(only, stopId) {
    const all = await load();
    if (only && !all.voyages[only]) return;
    window.speechSynthesis?.getVoices(); // la liste se remplit après un premier appel
    const ids = only ? [only] : Object.keys(all.voyages);
    $(".voyage-start").innerHTML = `<h2>${only ? all.voyages[only].titre[LANG] : t("Voyages commentés", "Guided journeys")}</h2>
      <p>${t("Le pilote automatique vous emmène et une voix vous guide. Montez le son.", "The autopilot flies and a voice guides you. Turn your sound up.")}</p>
      ${only ? `<button type="button" class="card-action" data-go="${only}" data-at="${stopId || ""}">${t("Partir", "Set off")}</button>`
        : `<div class="voyage-list">${ids.map((id) => {
          const v = all.voyages[id];
          const length = [v.depart, ...v.arrets.map((s) => s.texte)].reduce((n, x) => n + x[LANG].length, 0);
          return `<button type="button" data-go="${id}" style="background-image:linear-gradient(to top, rgba(2,6,14,.95) 18%, rgba(2,6,14,.4) 70%, rgba(2,6,14,.1)), url('img/voyages/${id}.webp')"><strong>${v.titre[LANG]}</strong><span>${v.sous[LANG]}</span><small>${v.arrets.length} ${t("arrêts", "stops")} · ${Math.round((length / 16 + v.arrets.length * 14) / 60)} min</small></button>`;
        }).join("")}</div>`}
      <button type="button" class="card-action" data-do="quit">${t("Plus tard", "Maybe later")}</button>`;
    root.classList.remove("hidden");
    $(".voyage-start [data-go]").focus();
  }
  const cruise = setupCroisiere(root, scene);
  const rocks = makeRockField();
  button.addEventListener("click", () => choose());

  root.addEventListener("click", (e) => {
    const target = e.target.closest("button");
    if (!target) return;
    const { do: what, go: id, at, stop } = target.dataset;
    if (id) go(id, at);
    else if (stop !== undefined) jump(Number(stop));
    else if (what === "quit") quit();
    else if (what === "more") { quit(); choose(); }
    else if (what === "pause") setPaused(!paused);
    else if (what === "text") { settings.sousTitres = settings.sousTitres === false; save(); showText(); }
    else if (what === "prev") jump(Math.max(0, trip.index - (trip.phase === "route" || trip.time < 4 ? 1 : 0)));
    else if (what === "next") trip.phase === "route" ? arrive() : jump(trip.index + 1);
    if (trip) target.blur();
  });
  window.addEventListener("keydown", (e) => {
    if (root.classList.contains("hidden")) return;
    if (e.key === "Escape") quit();
    else if (!trip) { e.stopImmediatePropagation(); return; } // Tab et Entrée servent à choisir le voyage
    else if (e.key === " ") setPaused(!paused);
    else if (e.key === "ArrowRight") $('[data-do="next"]').click();
    else if (e.key === "ArrowLeft") $('[data-do="prev"]').click();
    else if (e.key === "Tab" || e.key === "Enter") { e.stopImmediatePropagation(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener("visibilitychange", () => { if (trip && document.hidden) setPaused(true); });

  function updateRoute(dt) {
    const { body, stop, first, map } = trip;
    const k = Math.min(1, trip.time / trip.duration);
    viewAt(stop, body, 0);
    // Vue d'ensemble : on regarde d'abord la carte du système, puis on plonge
    const hold = map ? 0.34 : first ? 0 : 0.1;
    const m = clamp((k - hold) / (1 - hold), 0, 1);
    trip.path(m, camera.position).add(center);
    camera.up.copy(trip.lift).lerp(stop.axe ? axis : UP, smoothstep(m, 0.3, 0.95)).normalize();
    v1.copy(center).addScaledVector(aim, smoothstep(m, 0.8, 1));
    camera.lookAt(v1);
    const glance = smoothstep(k, hold * 0.4, map ? hold * 1.5 : 0.14);
    if (glance < 1) camera.quaternion.slerpQuaternions(trip.look, camera.quaternion.clone(), ease(glance));
    // Le vaisseau vole devant la caméra, et s'efface avant d'atteindre un astre à peine plus grand que lui
    const flying = m > 0.03 && m < 0.72;
    ship.group.visible = flying;
    if (flying) {
      ship.group.position.set(0, -9, -40 - 30 * smoothstep(m, 0.55, 0.72)).applyQuaternion(camera.quaternion).add(camera.position);
      ship.group.quaternion.copy(camera.quaternion);
    }
    if (map && m > 0.3) { trip.map = false; trip.stage.map(false); }
    if (k > 0.35 && !first) showTitle(null);
    if (k > 0.5 && first) showTitle(null);
    if (k >= 1 && (!trip.narration || trip.narration.done)) arrive();
  }

  function updateStop() {
    const { body, stop, data, narration } = trip;
    const progress = narration.progress;
    ship.group.visible = false;
    viewAt(stop, body, progress);
    camera.position.copy(center).add(offset);
    camera.up.copy(stop.axe ? axis : UP);
    camera.lookAt(v1.copy(center).add(aim));
    if (trip.time > 6) showTitle(null);
    if (stop.radar) {
      const [from, to] = stop.radar;
      body.decor?.sweep(smoothstep(progress, from, from + 0.07) + smoothstep(progress, to, to + 0.07));
    }
    showPhoto(stop.photos?.findLast((p) => p.at <= progress && progress < (p.fin ?? 1.1)) || null);
    if (narration.done && !trip.over) {
      if (trip.index < data.arrets.length - 1) {
        if (trip.time > (trip.leave ||= trip.time + 1.6)) { trip.leave = 0; travel(trip.index + 1); }
      } else {
        ending(true);
        trip.finished = true;
      }
    }
  }

  return {
    /** Lien direct : le son n'est permis qu'après un geste du visiteur. */
    offer(query) {
      const [id, stopId] = query.split(":");
      return choose(id === "encelade" ? "saturne" : id, id === "encelade" ? "encelade" : stopId);
    },
    go: async (id, stopId) => { await load(); go(id, stopId); },
    get active() { return Boolean(trip); },
    get trip() { return trip; },
    get timeFactor() { return paused ? 0 : SLOW[trip.phase]; },
    update(dt) {
      const step = paused ? 0 : dt;
      locate(trip.body);
      trip.narration?.update(step);
      trip.time += step;
      if (trip.phase === "route") updateRoute(step);
      else updateStop();
      ship.engineTrail.visible = false;
      const sentence = trip.narration && !trip.over ? trip.narration.sentence : "";
      if (sentence !== trip.sentence) { trip.sentence = sentence; $(".voyage-text").textContent = sentence; }
      const now = steps.children[trip.index];
      const done = trip.phase === "arret" ? trip.narration?.progress ?? 0 : 0;
      if (Math.abs(done - (trip.filled ?? -1)) > 0.004) { trip.filled = done; now?.style.setProperty("--fait", done.toFixed(3)); }
      const route = trip.phase === "route";
      const k = route ? trip.time / trip.duration : 0;
      cruise.update(step, camera, {
        moving: route ? smoothstep(k, 0.02, 0.22) * (1 - smoothstep(k, 0.62, 1)) : 0,
        name: nameOf(trip.stop), distance: camera.position.distanceTo(center), audible: sound.audible(), paused,
      });
      // Autour des mondes de la ceinture, les petits corps passent au premier plan
      const belt = BELT.test(trip.stop.corps) && (!route || k > 0.82);
      if (belt !== Boolean(rocks.parent)) { rocks.userData.collisions?.clear(); belt ? scene.add(rocks) : scene.remove(rocks); }
      if (belt) rocks.userData.update(step, camera, center, trip.body.radius, worldsAround(trip.body), !route);
      if (Math.abs(camera.fov - 48) > 0.1) { camera.fov = 48; camera.updateProjectionMatrix(); }
      // Le lieu visité est cadré à côté de la photo et des sous-titres
      const wide = camera.aspect > 1;
      const settle = trip.phase === "arret" ? Math.min(1, trip.time / 3) : 0;
      trip.shift = lerp(trip.shift, wide && trip.shown && trip.phase === "arret" ? 0.11 : 0, Math.min(1, dt * 2));
      const w = camera.aspect * 1000;
      camera.setViewOffset(w, 1000, w * trip.shift, (wide ? 60 : -30) * settle, w, 1000);
      camera.updateMatrixWorld();
      if (trip.body.decor && !trip.shownDecor) { trip.shownDecor = true; trip.body.decor.show(true); }
      trip.body.spin?.(step);
      trip.body.decor?.update(step, camera, innerHeight * Math.min(devicePixelRatio, 2));
    },
  };
}
