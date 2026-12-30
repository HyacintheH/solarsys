/**
 * Souvenirs du cockpit, tous à gagner et suspendus en haut du pare-brise :
 * un médaillon par tampon du carnet, et des pendentifs pour quelques exploits.
 * Ils se balancent avec le vaisseau.
 * Pour ajouter un pendentif : une ligne dans CHARMS et son image img/souvenirs/<id>.svg.
 */
import { t } from "./i18n.js";
import { settings, save } from "./Settings.js";
import { ALL, ALL_PLANETS, earned, nameOf, notify, stampSrc } from "./Carnet.js";

const CHARMS = [
  { id: "des", name: t("Dés en mousse", "Fuzzy dice"), how: t("Réunis 5 tampons", "Collect 5 stamps"), won: (s) => s.length >= 5 },
  { id: "marguerite", name: "Marguerite", how: t("Retrouve la vache perdue", "Find the lost cow"), won: (s) => s.includes("marguerite") },
  { id: "fusee", name: t("Fusée", "Rocket"), how: t("Visite les 8 planètes", "Visit all 8 planets"), won: (s) => ALL_PLANETS.every((id) => s.includes(id)) },
  { id: "astronaute", name: t("Astronaute", "Astronaut"), how: t("Réunis 15 tampons", "Collect 15 stamps"), won: (s) => s.length >= 15 },
  { id: "etoile", name: t("Médaille de Commandant", "Commander's medal"), how: t("Complète le carnet", "Complete the logbook"), won: (s) => s.length >= ALL.length },
];
const charmSrc = (id) => `img/souvenirs/${id}.svg`;
// Dans les réglages, un médaillon s'écrit « stamp:<id> » et un pendentif « charm:<id> »
const picture = (key) => {
  const [kind, id] = key.split(":");
  return kind === "charm" ? `<img src="${charmSrc(id)}" alt="">` : `<b class="ck-medal"><img src="${stampSrc(id)}" alt=""></b>`;
};

// Places le long du pare-brise, en % de sa largeur ; le centre reste libre pour les boutons
const PLACES = [27.6, 70.4, 22.8, 74.8, 32.4, 79.2, 37.2, 66, 18, 83.6];
const edge = (x) => 7 - 0.0022 * (x - 50) ** 2; // bord de la traverse, relevé sur l'image

export function setupSouvenirs({ root, ship }) {
  const row = document.createElement("div");
  row.className = "ck-pendants";
  root.append(row);

  const modal = document.createElement("div");
  modal.id = "charm-modal";
  modal.className = "card-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", t("Pendentifs", "Charms"));
  document.getElementById("world").appendChild(modal);

  const wonKeys = () => {
    const s = earned();
    return [...s.map((id) => `stamp:${id}`), ...CHARMS.filter((c) => c.won(s)).map((c) => `charm:${c.id}`)];
  };
  let won = wonKeys();

  // Une entrée par place, null si elle est vide
  const hung = PLACES.map(() => null);
  function hang(key) {
    if (hung.includes(key)) return;
    let place = hung.indexOf(null);
    // Tout est pris : un médaillon laisse sa place, un pendentif d'exploit en dernier recours
    if (place < 0) place = Math.max(0, hung.findIndex((k) => k.startsWith("stamp:")));
    hung[place] = key;
  }
  if (Array.isArray(settings.hung)) hung.forEach((_, i) => { if (won.includes(settings.hung[i])) hung[i] = settings.hung[i]; });
  else won.slice(-PLACES.length).forEach(hang);

  let swings = [];
  function draw() {
    const filled = hung.map((key, place) => ({ key, place })).filter(({ key }) => key)
      .sort((a, b) => b.key.startsWith("charm:") - a.key.startsWith("charm:")); // les exploits d'abord
    if (!filled.length) filled.push({ key: null, place: 0 }); // un crochet vide, pour ouvrir le choix
    row.replaceChildren(...filled.map(({ key, place }, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ck-pendant";
      button.title = t("Choisir les pendentifs", "Pick your charms");
      button.setAttribute("aria-label", button.title);
      button.innerHTML = key ? picture(key) : "<i></i>";
      const x = PLACES[place];
      // --i : rang pour les téléphones tenus debout, où quatre seulement tiennent
      button.style.cssText = `--x:${x}%;--y:${edge(x).toFixed(1)}%;--i:${i};--fil:${1 + (place % 3) * 0.12}`;
      button.classList.toggle("extra", i > 3);
      button.classList.toggle("last", place === PLACES.length - 1);
      button.addEventListener("click", () => { button.blur(); open(); }); // sans focus : Espace reste le frein
      return button;
    }));
    swings = [...row.children].map((el, i) => ({ el, side: { x: 0, v: 0 }, back: { x: 0, v: 0 }, stiff: 30 + (i * 7) % 11, phase: i * 1.7 }));
  }
  function store() {
    settings.hung = [...hung];
    save();
  }

  function open() {
    const item = (key, name, how) => {
      const has = won.includes(key);
      return `<button type="button" data-key="${key}" aria-pressed="${hung.includes(key)}" ${has ? "" : "disabled"}>${picture(key)}${has ? name : "?"}<small>${how}</small></button>`;
    };
    modal.innerHTML = `<div class="card-box charm-box">
      <h2>${t("Pendentifs", "Charms")} · ${won.length}/${CHARMS.length + ALL.length}</h2>
      <p>${t(`Clique pour accrocher ou décrocher, jusqu'à ${PLACES.length} à la fois.`, `Click to hang or take down, up to ${PLACES.length} at a time.`)}</p>
      <div class="charm-list">${CHARMS.map((c) => item(`charm:${c.id}`, c.name, c.how)).join("")}</div>
      <div class="charm-list medals">${ALL.map((id) => item(`stamp:${id}`, "", nameOf(id))).join("")}</div>
      <div class="carnet-actions"><button type="button" data-action="close">${t("Fermer", "Close")}</button></div></div>`;
    modal.classList.remove("hidden");
  }
  const close = () => modal.classList.add("hidden");
  modal.addEventListener("click", (e) => {
    const key = e.target.closest("[data-key]:not(:disabled)")?.dataset.key;
    if (key) {
      if (hung.includes(key)) hung[hung.indexOf(key)] = null;
      else hang(key);
      store();
      draw();
      modal.querySelectorAll("[data-key]").forEach((b) => b.setAttribute("aria-pressed", String(hung.includes(b.dataset.key))));
    } else if (e.target === modal || e.target.dataset.action === "close") close();
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  // Un nouveau souvenir s'accroche tout seul
  window.addEventListener("solarsys:stamped", () => {
    const now = wonKeys();
    const fresh = now.filter((key) => !won.includes(key));
    won = now;
    fresh.forEach((key) => {
      hang(key);
      const charm = CHARMS.find((c) => key === `charm:${c.id}`);
      if (charm) notify(charmSrc(charm.id), `${t("Nouveau pendentif", "New charm")} : ${charm.name}`);
    });
    if (fresh.length) { store(); draw(); }
  });
  draw();

  // Balancement : deux ressorts amortis, de côté (virages) et vers nous (accélération)
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const spring = (s, target, stiff, dt) => {
    s.v += ((target - s.x) * stiff - s.v * 1.9) * dt;
    s.x += s.v * dt;
  };
  let last = 0;
  let yaw = null;
  let turning = 0;

  function update() {
    const now = performance.now();
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    if (still.matches || !dt) return;
    const delta = yaw === null ? 0 : Math.atan2(Math.sin(ship.yaw - yaw), Math.cos(ship.yaw - yaw));
    yaw = ship.yaw;
    turning += (Math.max(-1, Math.min(1, delta / dt)) - turning) * Math.min(1, dt * 8);
    swings.forEach(({ el, side, back, stiff, phase }) => {
      // Virage à gauche (lacet croissant) : la force centrifuge les pousse à droite
      spring(side, -turning * 22 + Math.sin(now / 1300 + phase) * 1.6, stiff, dt);
      spring(back, ship.isBoosting ? 26 : 0, stiff, dt);
      el.style.transform = `perspective(420px) rotateZ(${side.x.toFixed(2)}deg) rotateX(${(-back.x).toFixed(2)}deg)`;
    });
  }

  return { update };
}
