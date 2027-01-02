/**
 * Visite guidée : un projecteur passe de bouton en bouton. Proposée à la première venue,
 * puis disponible en permanence (🎓). Le cockpit a la sienne : elle se lance à la première montée à bord.
 */
import { t } from "./i18n.js";
import { settings, save } from "./Settings.js";
import { touche } from "./Clavier.js";
import { openDrawer } from "./Poche.js";

const compact = () => document.body.classList.contains("compact");

const ARRIVAL = t("Cette bannière ouvre les photos et la fiche du lieu (touche Entrée). Ferme-la avec × ou Échap : elle reviendra à la prochaine arrivée.", "This banner opens the photos and details of the place (Enter key). Close it with × or Esc: it comes back the next time you arrive somewhere.");

const STEPS = [
  ["#planet-menu", t("Les destinations", "Destinations"),
    t("Clic gauche : saut en hyperespace. Clic droit : le cap est fixé, le vaisseau s'oriente et il suffit d'aller tout droit.", "Left click: hyperspace jump. Right click: a course is set, the ship turns by itself and you just fly straight.")],
  ['.menu-fold[data-section="solar"]', t("Systèmes", "Systems"), t("Le système solaire, et d'autres étoiles avec leurs planètes.", "The Solar System, and other stars with their planets.")],
  ['.menu-fold[data-section="stars"]', t("Étoiles", "Stars"), t("Un exemple de chaque type d'étoile, de la naine rouge au trou noir.", "One example of every type of star, from red dwarf to black hole.")],
  ['.menu-fold[data-section="universe"]', t("Univers", "Universe"), t("Sondes, nébuleuses, galaxies, trou noir… et un trou de ver.", "Probes, nebulae, galaxies, a black hole… and a wormhole.")],
  [".menu-brand", "SolarSys", t("Pour revenir voir le système solaire d'en haut.", "Takes you back above the Solar System.")],
  ["#btn-camera-mode", t("La vue", "The view"), t("Derrière le vaisseau, dans le cockpit, ou caméra libre.", "Behind the ship, inside the cockpit, or free camera.")],
  ["#ship-hud", t("Tableau de bord", "Flight display"), t("Où tu es, ta vitesse, et la vraie distance jusqu'à ta cible.", "Where you are, your speed, and the true distance to your target.")],
  ["#proximity-prompt", t("Tu es arrivé", "You have arrived"), ARRIVAL],
  ["#btn-survol-near", t("Survoler Mars", "Fly over Mars"), t("Descends au ras du sol, sur le vrai relief de Mars : canyons, volcans… et sept robots à qui faire coucou.", "Drop down to ground level over the real terrain of Mars: canyons, volcanoes… and seven robots to wave to.")],
  ["#flight-controls-bar", t("Piloter", "Flying"), () => t(`${touche("KeyW")} et ${touche("KeyS")} avancent et reculent, ${touche("KeyA")} et ${touche("KeyD")} (ou ← →) tournent. ↑ monte, ↓ descend. Maintiens Maj pour le turbo : il accélère tant que rien n'est proche.`, `${touche("KeyW")} and ${touche("KeyS")} move forward and back, ${touche("KeyA")} and ${touche("KeyD")} (or ← →) turn. ↑ climbs, ↓ descends. Hold Shift to boost: it keeps speeding up while nothing is near.`)],
  ["#speed-controls", t("Le temps", "Time"), t("À x1, une seconde vaut une heure. Accélère pour voir tourner les planètes.", "At x1, one second is one hour. Speed it up to watch the planets move.")],
  ["#btn-pause", "Pause", t("Fige les astres ; le vaisseau, lui, vole toujours.", "Freezes planets and moons; your ship keeps flying.")],
  ["#btn-view", t("L'affichage", "Display"), t("Noms, orbites, ou plus rien du tout pour une belle photo.", "Names, orbits, or nothing at all for a clean picture.")],
  ["#btn-voyage", t("Voyages commentés", "Guided journeys"), t("Le pilote automatique t'emmène, une voix raconte : les planètes, les lunes de Saturne et de Jupiter, la ceinture de Kuiper.", "The autopilot takes you along while a voice tells the story: the planets, the moons of Saturn and Jupiter, the Kuiper Belt.")],
  ["#btn-share", t("Partager", "Share"), t("Un lien vers l'endroit où tu es, avec ou sans le décollage.", "A link to where you are, with or without the lift-off.")],
  ["#btn-radio", t("Allô la Terre ?", "Hello Earth?"), t("Envoie un message et vois combien de temps il met à arriver.", "Send a message and see how long it takes to get there.")],
  ["#btn-cow", t("Où est Marguerite ?", "Where is Marguerite?"), t("Une vache s'est perdue dans l'espace. Suis les indices.", "A cow is lost in space. Follow the clues.")],
  ["#btn-postcard", t("Carte postale", "Postcard"), t("Une photo de ta vue, à garder ou à envoyer.", "A picture of your view, to keep or to send.")],
  ["#btn-carnet", t("Carnet de vol", "Logbook"), t("Un tampon par lieu visité, et un diplôme à la fin.", "One stamp per place visited, and a diploma at the end.")],
  ["#btn-rush", t("Pluie d'astéroïdes", "Asteroid shower"), t("Un jeu d'adresse d'une minute.", "A one-minute game of skill.")],
  ["#btn-real-scale", t("Plan à l'échelle", "Scale map"), t("Le système solaire vu d'en haut, pour sentir le vide.", "The Solar System from above, to feel how empty it is.")],
  ["#btn-sound-toggle", t("Le son", "Sound"), t("Trois modes, en cliquant : actif, sans musique (les sons du vaisseau restent) ou coupé.", "Click to cycle: on, no music (ship sounds stay) or off.")],
  ["#btn-settings", t("Réglages", "Settings"), t("Les touches de ton clavier, la finesse de l'image, la vue verticale inversée, la manette ou le joystick.", "Your keyboard keys, image sharpness, inverted look, controller or joystick.")],
  ["#btn-tour", t("Bon voyage !", "Have a good trip!"), t("Tu peux relancer cette visite ici quand tu veux.", "You can replay this tour here at any time.")],
];

// Sur téléphone : la barre, les commandes, puis ce que range « Plus »
const FROM_MORE = ["#btn-share", "#btn-radio", "#btn-cow", "#btn-postcard", "#btn-rush", "#btn-real-scale", "#btn-settings", "#btn-camera-mode", "#btn-view", "#speed-controls", "#btn-pause", "#btn-sound-toggle", "#btn-tour"];
const POCKET_STEPS = [
  ['[data-entree="explorer"]', t("Explorer", "Explore"), t("Planètes, étoiles, galaxies : touche une destination pour y sauter en hyperespace. Un appui long fixe seulement le cap, et il suffit d'aller tout droit.", "Planets, stars, galaxies: tap a destination to jump there through hyperspace. Press and hold to set a course instead, then just fly straight.")],
  ['[data-entree="visites"]', t("Visites guidées", "Guided tours"), t("Le pilote automatique t'emmène, une voix raconte : les planètes, les lunes de Saturne et de Jupiter, la ceinture de Kuiper.", "The autopilot takes you along while a voice tells the story: the planets, the moons of Saturn and Jupiter, the Kuiper Belt.")],
  ['[data-entree="carnet"]', t("Carnet de vol", "Logbook"), t("Un tampon par lieu visité, et un diplôme à la fin.", "One stamp per place visited, and a diploma at the end.")],
  ["#vol-avancer", t("Avancer", "Go"), t("Garde le doigt dessus pour avancer, lâche pour ralentir. Glisse un doigt sur l'espace pour orienter le vaisseau.", "Keep your finger on it to fly, let go to slow down. Drag a finger across space to steer.")],
  ["#vol-turbo", "Turbo", t("Pour les grandes distances : il accélère tant que rien n'est proche. Les autres commandes de vol s'activent dans les réglages.", "For long distances: it speeds up as long as nothing is close. More flight controls can be turned on in the settings.")],
  ["#pad-left", t("Avancer", "Moving"), t("▲ avance, ▼ recule, ■ freine. Glisse le doigt sur l'espace pour orienter le vaisseau.", "▲ forward, ▼ reverse, ■ brake. Drag your finger across space to steer.")],
  ["#pad-right", t("Monter, descendre, foncer", "Up, down, boost"), t("⤒ monte, ⤓ descend. ⚡ est le turbo : garde-le appuyé avec ▲.", "⤒ climbs, ⤓ descends. ⚡ is the boost: hold it together with ▲.")],
  ["#ship-hud", t("Où tu es", "Where you are"), t("Ta cible et sa vraie distance, le secteur, ta vitesse. Touche-la pour rouvrir la carte du lieu.", "Your target and its true distance, the sector, your speed. Tap it to bring back the place card.")],
  ...STEPS.filter(([selector]) => ["#proximity-prompt", "#btn-survol-near"].includes(selector)),
  ['[data-entree="plus"]', t("Plus", "More"), t("Tout le reste est rangé ici. Voyons ce qu'on y trouve.", "Everything else lives here. Let's see what's inside.")],
  ...FROM_MORE.map((selector) => STEPS.find((step) => step[0] === selector)),
];

// À bord. Quatrième élément : l'écran à afficher d'abord sur téléphone.
const COCKPIT_STEPS = [
  [".ck-glass", t("Bienvenue à bord !", "Welcome aboard!"),
    () => compact()
      ? t("Voici ton pare-brise. Glisse le doigt sur l'espace pour orienter le vaisseau.", "This is your windshield. Drag your finger across space to steer the ship.")
      : t("Voici ton pare-brise. Fais glisser la souris pour orienter le vaisseau ; les touches de pilotage restent les mêmes : ↑ et ↓ pour monter et descendre, Maj pour le turbo.", "This is your windshield. Drag the mouse to steer the ship; the flight keys stay the same: ↑ and ↓ to climb and descend, Shift to boost.")],
  [".ck-tabs", t("Trois écrans", "Three screens"), t("Navigation, vol, systèmes : touche un onglet pour changer d'écran.", "Navigation, flight, systems: tap a tab to switch screens.")],
  ["#ck-nav", "Navigation",
    () => compact()
      ? t("Touche une destination et regarde devant toi : c'est parti pour l'hyperespace. Un appui long fixe seulement le cap.", "Tap a destination and look ahead: off you go through hyperspace. Press and hold to set a course instead.")
      : t("Clique sur une destination et regarde devant toi : c'est parti pour l'hyperespace. Un clic droit fixe seulement le cap.", "Click a destination and look ahead: off you go through hyperspace. Right-click to set a course instead."), "nav"],
  ["#ck-nav > header", t("Voir en grand", "Enlarge a screen"), t("Clique sur le titre d'un écran pour l'agrandir. Il se range tout seul quand tu choisis une destination.", "Click a screen's title to enlarge it. It folds away by itself when you pick a destination.")],
  ["#ck-flight", t("Vol", "Flight"), t("Où tu es, ta vitesse, et la vraie distance jusqu'à ta cible.", "Where you are, your speed, and the true distance to your target."), "flight"],
  ["#ck-systems", t("Systèmes", "Systems"), t("La date, la vitesse du temps, la pause et le son (actif, sans musique ou coupé). À l'arrivée, la fiche de la planète s'affiche ici. Pour les autres lieux, une bannière propose de les observer ; × ou Échap la ferme.", "The date, the speed of time, pause and sound (on, no music or off). When you arrive, the planet's details show up here. For other places, a banner offers to observe them; × or Esc closes it."), "systems"],
  ["#proximity-prompt", t("Tu es arrivé", "You have arrived"), ARRIVAL],
  [".ck-pendant", t("Tes souvenirs", "Your souvenirs"), t("Chaque tampon du carnet devient un médaillon, et certains exploits offrent un pendentif. Clique dessus pour choisir ceux que tu accroches.", "Each logbook stamp becomes a medallion, and some feats earn you a charm. Click one to choose what you hang.")],
  ["#btn-camera-mode", t("Changer de vue", "Change view"), t("Pour quitter le cockpit et passer en caméra libre.", "Leaves the cockpit for the free camera.")],
  ["#btn-tour", t("Bon vol !", "Have a good flight!"), t("Tu peux revoir cette présentation ici quand tu veux.", "You can replay this introduction here at any time.")],
];

export function setupTour({ prepare, cockpit }) {
  const world = document.getElementById("world");
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-tour";
  button.innerHTML = `🎓<span>${t("Visite guidée", "Guided tour")}</span>`;
  button.title = t("Visite guidée", "Guided tour");
  button.setAttribute("aria-label", button.title);
  document.getElementById("explore-bar").appendChild(button);

  const root = document.createElement("div");
  root.id = "tour";
  root.className = "hidden";
  root.innerHTML = `<div class="tour-light"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <small></small><h2 id="tour-title"></h2><p aria-live="polite"></p>
      <div><button type="button" class="card-action" data-do="back">←</button>
      <button type="button" class="card-action" data-do="next"></button>
      <button type="button" class="card-action" data-do="stop">${t("Terminer", "End tour")}</button></div></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  $('[data-do="back"]').setAttribute("aria-label", t("Étape précédente", "Previous step"));

  let steps = [];
  let at = 0;
  let onBoard = false; // la visite en cours est celle du cockpit
  const active = () => !root.classList.contains("hidden");
  const find = (selector) => document.querySelector(selector);

  const show = () => {
    const [selector, title, text, screen] = steps[at];
    if (screen) cockpit.show(screen);
    const target = find(selector);
    // Sur téléphone, une partie des boutons est rangée dans le tiroir « Plus »
    if (!onBoard) openDrawer(target.closest("#poche-plus") ? "plus" : "");
    target.scrollIntoView({ block: "nearest" });
    const box = target.getBoundingClientRect();
    const light = $(".tour-light").style;
    const left = Math.max(4, box.left - 6);
    const top = Math.max(4, box.top - 6);
    const right = Math.min(innerWidth - 4, box.right + 6);
    const bottom = Math.min(innerHeight - 4, box.bottom + 6);
    Object.assign(light, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    $("small").textContent = `${at + 1} / ${steps.length}`;
    $("h2").textContent = title;
    $("p").textContent = typeof text === "function" ? text() : text;
    $('[data-do="next"]').textContent = at === steps.length - 1 ? t("C'est parti", "Let's go") : t("Suivant →", "Next →");
    $('[data-do="back"]').disabled = at === 0;
    $('[data-do="stop"]').hidden = at === steps.length - 1;
    // La carte se met du côté où il y a de la place
    const card = $(".tour-card");
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const clamp = (v, max) => Math.max(10, Math.min(v, max - 10));
    let x = clamp((left + right) / 2 - w / 2, innerWidth - w);
    let y = bottom + 14;
    if (y + h > innerHeight - 10) y = top - h - 14;
    if (y < 10) { // élément très haut (le menu) : la carte passe à côté
      y = clamp(innerHeight / 2 - h / 2, innerHeight - h);
      x = right + 14 + w < innerWidth ? right + 14 : clamp(left - w - 14, innerWidth - w);
    }
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
    $('[data-do="next"]').focus({ preventScroll: true });
  };
  const stop = () => {
    root.classList.add("hidden");
    openDrawer();
    if (onBoard) cockpit.show("nav");
  };
  const move = (step) => {
    if (at + step >= steps.length) return stop();
    at = Math.max(0, at + step);
    show();
  };
  const start = () => {
    onBoard = cockpit.aboard;
    settings[onBoard ? "cockpitToured" : "toured"] = true;
    save();
    if (onBoard) cockpit.shrink();
    else {
      offer.remove();
      prepare();
    }
    openDrawer();
    steps = (onBoard ? COCKPIT_STEPS : compact() ? POCKET_STEPS : STEPS).filter(([selector, , , screen]) => {
      if (screen) cockpit.show(screen);
      return find(selector)?.offsetWidth;
    });
    if (onBoard) cockpit.show("nav");
    at = 0;
    root.classList.remove("hidden");
    show();
  };
  root.addEventListener("click", (e) => {
    const what = e.target.dataset?.do;
    if (what === "next") move(1);
    if (what === "back") move(-1);
    if (what === "stop") stop();
  });
  // Pendant la visite, le clavier ne pilote pas
  window.addEventListener("keydown", (e) => {
    if (!active()) return;
    if (e.key === "Escape") stop();
    else if (e.key === "ArrowRight") move(1);
    else if (e.key === "ArrowLeft") move(-1);
    else if (["Enter", " ", "Tab"].includes(e.key)) { e.stopPropagation(); return; }
    e.preventDefault();
    e.stopPropagation();
  }, true);
  window.addEventListener("resize", () => active() && show());
  button.addEventListener("click", start);

  // Première venue : une proposition discrète, jamais imposée
  const offer = document.createElement("div");
  offer.id = "tour-offer";
  offer.innerHTML = `<span>${t("Première visite ?", "First time here?")}</span>
    <button type="button" class="card-action">${t("Faire le tour des boutons", "Show me the buttons")}</button>
    <button type="button" class="tour-no" aria-label="${t("Non merci", "No thanks")}">×</button>`;
  if (!settings.toured) world.appendChild(offer);
  offer.querySelector(".card-action").addEventListener("click", start);
  offer.querySelector(".tour-no").addEventListener("click", () => {
    settings.toured = true;
    save();
    offer.remove();
  });

  return {
    start,
    get active() { return active(); },
    /** À chaque image. free : rien d'autre n'occupe le pilote (saut, galerie, autre galaxie…). */
    update(free) {
      if (active()) {
        if (onBoard && !cockpit.aboard) stop(); // on a quitté le cockpit entre-temps
      } else if (free && cockpit.aboard && !settings.cockpitToured) start();
    },
  };
}
