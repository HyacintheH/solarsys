/**
 * Voyages commentés (data/voyages.json) : le pilote automatique emmène le vaisseau, une voix raconte,
 * la caméra se pose devant chaque lieu et les photos défilent. Lancé par ?voyage=<id>.
 *
 * La voix est le fichier audio/voyages/<langue>/<id>.mp3 ; tant qu'il manque, la synthèse vocale du
 * navigateur le remplace, et à défaut de voix les sous-titres avancent au rythme de la lecture.
 */
import * as THREE from "three";
import { LANG, t } from "./i18n.js";
import { createEncelade } from "./Encelade.js";

const DECORS = { enceladus: createEncelade };
const SLOW = { cruise: 1 / 60, stop: 1 / 400 }; // le temps ralentit : Encelade boucle son orbite en 33 s à x1
const UP = new THREE.Vector3(0, 1, 0);
const ease = (x) => x * x * (3 - 2 * x);

/** La voix d'un passage : progress (0 à 1) pilote sous-titres, caméra et photos. */
function createNarration(segment, muted, recorded) {
  const text = segment.text[LANG];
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

export function setupVoyage({ scene, camera, ship, planets, sound, prepare, restore }) {
  const root = document.createElement("div");
  root.id = "voyage";
  root.className = "hidden";
  root.innerHTML = `
    <div class="voyage-start"><h2></h2><p>${t("Le pilote automatique vous emmène et une voix vous guide. Montez le son.", "The autopilot flies and a voice guides you. Turn your sound up.")}</p>
      <button type="button" class="card-action" data-do="go">${t("Partir", "Set off")}</button>
      <button type="button" class="card-action" data-do="quit">${t("Plus tard", "Maybe later")}</button></div>
    <figure class="voyage-photo hidden"><img alt=""><figcaption><span></span><small></small></figcaption></figure>
    <p class="voyage-text" aria-live="off"></p>
    <div class="voyage-bar"><progress max="1" value="0"></progress>
      <button type="button" class="card-action" data-do="pause"></button>
      <button type="button" class="card-action" data-do="skip">${t("Passer", "Skip")} ⏭</button>
      <button type="button" class="card-action" data-do="quit">${t("Quitter", "Leave")} ✕</button></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const photo = $(".voyage-photo");
  const image = photo.querySelector("img");
  image.onload = () => photo.classList.remove("hidden");
  image.onerror = () => photo.classList.add("hidden");

  let trip = null; // { data, planet, satellite, decor, phase, narration, time, shown, start }
  let pending = null;
  let paused = false;
  const moon = new THREE.Vector3();
  const home = new THREE.Vector3();
  const look = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const side = new THREE.Vector3();
  const sunward = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const step = new THREE.Quaternion();

  /** Point de vue autour de la lune, repéré depuis la direction du Soleil. */
  function viewpoint(azimut, hauteur, distance, out) {
    sunward.copy(moon).negate().setY(0).normalize();
    side.crossVectors(UP, sunward);
    const a = THREE.MathUtils.degToRad(azimut);
    const h = THREE.MathUtils.degToRad(hauteur);
    return out.copy(sunward).multiplyScalar(Math.cos(a) * Math.cos(h))
      .addScaledVector(side, Math.sin(a) * Math.cos(h))
      .addScaledVector(UP, Math.sin(h))
      .multiplyScalar(distance * trip.satellite.radius)
      .add(moon);
  }

  function viewAt(views, at, out) {
    const next = views.findIndex((v) => v.at >= at);
    const b = views[next < 0 ? views.length - 1 : next];
    const a = views[Math.max(0, (next < 0 ? views.length : next) - 1)];
    const k = b.at > a.at ? ease(THREE.MathUtils.clamp((at - a.at) / (b.at - a.at), 0, 1)) : 1;
    const mix = THREE.MathUtils.lerp;
    // Écran vertical : on recule pour garder la lune entière
    const narrow = Math.max(1, Math.min(2.1, 1.1 / camera.aspect));
    return viewpoint(mix(a.azimut, b.azimut, k), mix(a.hauteur, b.hauteur, k), mix(a.distance, b.distance, k) * narrow, out);
  }

  // Croisière : on arrive avec la planète derrière la lune. La distance diminue en proportion,
  // pour que la lune grossisse d'un bout à l'autre ; le virage vers le premier point de vue vient à la fin.
  function cruiseAt(k, out) {
    viewAt(trip.data.arret.vues, 0, offset).sub(moon);
    const near = offset.length();
    const far = trip.planet.visualRadius * 3.2;
    look.copy(moon).sub(home).normalize().addScaledVector(UP, 0.32).normalize();
    offset.normalize();
    turn.setFromUnitVectors(look, offset);
    step.identity().slerp(turn, ease(THREE.MathUtils.smoothstep(k, 0.45, 1)));
    return out.copy(look).applyQuaternion(step).multiplyScalar(far * Math.pow(near / far, ease(k))).add(moon);
  }

  // La lune est placée pour que la planète soit éclairée vue de l'arrivée
  function placeMoon() {
    const { planet, satellite } = trip;
    planet.mesh.getWorldPosition(home);
    let best = satellite.angle;
    let gap = Infinity;
    for (let i = 0; i < 72; i++) {
      satellite.pivot.rotation.y = (i / 72) * Math.PI * 2;
      satellite.mesh.getWorldPosition(moon);
      const off = Math.abs(moon.clone().sub(home).normalize().dot(home.clone().negate().normalize()) - 0.55);
      if (off < gap) { gap = off; best = satellite.pivot.rotation.y; }
    }
    satellite.angle = satellite.pivot.rotation.y = best;
    satellite.mesh.getWorldPosition(moon);
  }

  // Ni lignes d'orbite ni ceintures de points à l'image, et moins de lumière d'ambiance pour de vraies ombres
  function stage() {
    const hidden = [];
    const lights = [];
    scene.traverse((o) => {
      if ((o.isLine || (o.isPoints && o.parent === scene)) && o.visible && o !== ship.engineTrail) hidden.push(o), (o.visible = false);
      if (o.isAmbientLight || o.isHemisphereLight) lights.push([o, o.intensity]), (o.intensity *= 0.3);
    });
    return () => {
      hidden.forEach((o) => (o.visible = true));
      lights.forEach(([o, value]) => (o.intensity = value));
    };
  }

  function narrate(segment) {
    trip.narration?.stop();
    trip.narration = createNarration(segment, !sound.audible(), trip.data.voix.includes(LANG));
  }

  function showPhoto(entry) {
    if (trip.shown === entry) return;
    trip.shown = entry;
    photo.classList.add("hidden");
    if (!entry) return;
    photo.querySelector("span").textContent = entry[LANG];
    photo.querySelector("small").textContent = entry.credit;
    image.alt = entry[LANG];
    image.src = `https://images-assets.nasa.gov/image/${entry.id}/${entry.id}~${entry.taille}.jpg`;
  }

  function begin(phase) {
    trip.phase = phase;
    trip.time = 0;
    narrate(trip.data[phase]);
  }

  function setPaused(value) {
    paused = value;
    trip?.narration?.pause(value);
    $('[data-do="pause"]').textContent = value ? `▶ ${t("Reprendre", "Resume")}` : `⏸ ${t("Pause", "Pause")}`;
  }

  function ending(over) {
    if (trip) trip.over = over;
    $('[data-do="pause"]').hidden = $('[data-do="skip"]').hidden = over;
    $(".voyage-bar [data-do=quit]").textContent = over ? t("Terminer", "Finish") : `${t("Quitter", "Leave")} ✕`;
  }

  function go() {
    const { data } = pending;
    const planet = planets().find((p) => p.data.name === data.planet);
    const satellite = planet.satellites.find((s) => s.data.name === data.moon);
    prepare();
    sound.unlock();
    planet.loadAll();
    pending.decor ||= DECORS[data.moon](satellite, data);
    trip = { data, planet, satellite, decor: pending.decor, shown: null, unstage: stage() };
    placeMoon();
    root.classList.add("running");
    ending(false);
    setPaused(false);
    begin("depart");
    sound.duck(true);
  }

  function quit() {
    root.classList.add("hidden");
    root.classList.remove("running");
    if (!trip) return;
    trip.narration.stop();
    trip.unstage();
    camera.clearViewOffset();
    showPhoto(null);
    sound.duck(false);
    ship.group.visible = ship.engineTrail.visible = true;
    // Le vaisseau reste là où le voyage l'a mené, tourné vers la lune
    trip.satellite.mesh.getWorldPosition(moon);
    restore(camera.position, moon);
    trip = null;
  }
  root.addEventListener("click", (e) => {
    const what = e.target.closest("button")?.dataset.do;
    if (what === "go") go();
    if (what === "quit") quit();
    if (what === "pause") setPaused(!paused);
    if (what === "skip") trip.phase === "depart" ? begin("arret") : quit();
  });
  window.addEventListener("keydown", (e) => {
    if (root.classList.contains("hidden")) return;
    if (e.key === "Escape") quit();
    else if (e.key === " " && trip) setPaused(!paused);
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener("visibilitychange", () => { if (trip && document.hidden) setPaused(true); });

  return {
    /** Propose le voyage : le son n'est permis qu'après un geste du visiteur. */
    async offer(id) {
      const all = await fetch("data/voyages.json").then((r) => r.json());
      if (!all[id]) return;
      pending = { data: all[id] };
      window.speechSynthesis?.getVoices(); // la liste se remplit après un premier appel
      $("h2").textContent = all[id].title[LANG];
      root.classList.remove("hidden");
    },
    get active() { return Boolean(trip); },
    get timeFactor() { return paused ? 0 : trip.phase === "depart" ? SLOW.cruise : SLOW.stop; },
    update(dt) {
      const step = paused ? 0 : dt;
      const { data, narration } = trip;
      trip.satellite.mesh.getWorldPosition(moon);
      trip.planet.mesh.getWorldPosition(home);
      narration.update(step);
      trip.time += step;
      const progress = narration.progress;

      if (trip.phase === "depart") {
        const k = Math.min(1, trip.time / data.croisiere);
        cruiseAt(k, camera.position);
        // Le vaisseau vole devant la caméra, et s'efface avant d'atteindre une lune à peine plus grande que lui
        ship.group.visible = k < 0.72;
        camera.up.copy(UP);
        camera.lookAt(moon);
        ship.group.position.set(0, -9, -40).applyQuaternion(camera.quaternion).add(camera.position);
        ship.group.quaternion.copy(camera.quaternion);
        $("progress").value = k * 0.3;
        if (k >= 1 && narration.done) begin("arret");
      } else {
        ship.group.visible = false;
        viewAt(data.arret.vues, progress, camera.position);
        camera.lookAt(moon);
        showPhoto(data.arret.photos.findLast((p) => p.at <= progress) || null);
        $("progress").value = 0.3 + progress * 0.7;
        if (narration.done && !trip.over) ending(true);
      }
      ship.engineTrail.visible = false;
      $(".voyage-text").textContent = narration.sentence;
      if (Math.abs(camera.fov - 48) > 0.1) { camera.fov = 48; camera.updateProjectionMatrix(); }
      // Le lieu visité est cadré à côté de la photo et des sous-titres
      const wide = camera.aspect > 1;
      const settle = trip.phase === "arret" ? Math.min(1, trip.time / 3) : 0;
      trip.shift = THREE.MathUtils.lerp(trip.shift || 0, wide && trip.shown ? 0.11 : 0, Math.min(1, dt * 2));
      const w = camera.aspect * 1000;
      camera.setViewOffset(w, 1000, w * trip.shift * settle, (wide ? 90 : -30) * settle, w, 1000);
      camera.updateMatrixWorld();
      trip.decor.update(step, camera, innerHeight * Math.min(devicePixelRatio, 2));
    },
  };
}
