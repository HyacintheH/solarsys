/**
 * Souvenirs du cockpit, tous à gagner : un autocollant par tampon du carnet,
 * et un pendentif accroché au pare-brise qui se balance avec le vaisseau.
 * Pour ajouter un pendentif : une ligne dans CHARMS et son image img/souvenirs/<id>.svg.
 */
import { t } from "./i18n.js";
import { settings, save } from "./Settings.js";
import { ALL_PLANETS, TOTAL, earned, notify, stampSrc } from "./Carnet.js";

const CHARMS = [
  { id: "des", name: t("Dés en mousse", "Fuzzy dice"), how: t("Réunis 5 tampons", "Collect 5 stamps"), won: (s) => s.length >= 5 },
  { id: "marguerite", name: "Marguerite", how: t("Retrouve la vache perdue", "Find the lost cow"), won: (s) => s.includes("marguerite") },
  { id: "fusee", name: t("Fusée", "Rocket"), how: t("Visite les 8 planètes", "Visit all 8 planets"), won: (s) => ALL_PLANETS.every((id) => s.includes(id)) },
  { id: "astronaute", name: t("Astronaute", "Astronaut"), how: t("Réunis 15 tampons", "Collect 15 stamps"), won: (s) => s.length >= 15 },
  { id: "etoile", name: t("Médaille de Commandant", "Commander's medal"), how: t("Complète le carnet", "Complete the logbook"), won: (s) => s.length >= TOTAL },
];
const charmSrc = (id) => `img/souvenirs/${id}.svg`;

// Emplacements en % de l'image du cockpit : x, y, largeur, rotation (degrés).
// Ils se remplissent dans l'ordre où les tampons sont gagnés.
const SPOTS = [
  [4.9, 21, 2.7, -8], [95.1, 24, 2.7, 9], [5.6, 34, 2.7, 12], [94.4, 37, 2.7, -11],
  [13.5, 2.4, 2.5, -14], [86.5, 2.4, 2.5, 10], [6.1, 46, 2.7, -5], [93.8, 49, 2.7, 6],
  [17.5, 3, 2.5, 8], [82.5, 3, 2.5, -9], [12.6, 87, 3, -12], [87.4, 87, 3, 14],
  [4.5, 9, 2.5, 6], [95.6, 9, 2.5, -7], [27, 3.6, 2.5, -6], [73, 3.6, 2.5, 12],
  [5.3, 27.5, 2.6, -16], [94.8, 30.5, 2.6, 15], [22, 3.2, 2.5, 13], [78, 3.2, 2.5, -4],
  [5.9, 40, 2.6, 4], [94.1, 43, 2.6, -8], [35, 1.7, 2.6, 7], [65, 1.7, 2.6, -13],
  [6.5, 52, 2.6, 10], [93.4, 55, 2.6, -3], [43, 1.6, 2.6, -9], [57, 1.6, 2.6, 5],
  [4.7, 15, 2.6, 15], [95.4, 16, 2.6, -14], [50, 1.6, 2.6, 3], [9.5, 3, 2.5, 10],
];

export function setupSouvenirs({ root, ship }) {
  const decor = document.createElement("div");
  decor.className = "ck-decor";
  const pendant = document.createElement("button");
  pendant.type = "button";
  pendant.className = "ck-pendant";
  pendant.title = t("Choisir un pendentif", "Pick a charm");
  pendant.setAttribute("aria-label", pendant.title);
  root.append(decor, pendant);

  const modal = document.createElement("div");
  modal.id = "charm-modal";
  modal.className = "card-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", pendant.title);
  document.getElementById("world").appendChild(modal);

  const wonCharms = () => { const s = earned(); return CHARMS.filter((c) => c.won(s)); };
  let won = wonCharms().map((c) => c.id);

  function hang() {
    // Sans choix du joueur, le dernier de la liste ; « none » laisse le crochet vide
    const id = won.includes(settings.charm) ? settings.charm : settings.charm === "none" ? null : won.at(-1);
    pendant.innerHTML = id ? `<img src="${charmSrc(id)}" alt="">` : "<i></i>";
    return id;
  }

  let shown = 0;
  function stick() {
    const all = earned();
    all.slice(shown, SPOTS.length).forEach((id, i) => {
      const [x, y, w, r] = SPOTS[shown + i];
      const img = document.createElement("img");
      img.className = shown ? "ck-sticker new" : "ck-sticker";
      img.alt = "";
      img.src = stampSrc(id);
      img.style.cssText = `left:${x}%;top:${y}%;--w:${w}%;--r:${r}deg`;
      decor.appendChild(img);
    });
    shown = all.length;
  }

  function open() {
    const current = hang();
    modal.innerHTML = `<div class="card-box charm-box">
      <h2>${t("Pendentifs", "Charms")} · ${won.length}/${CHARMS.length}</h2>
      <div class="charm-list">${CHARMS.map(({ id, name, how }) => {
        const has = won.includes(id);
        return `<button type="button" data-charm="${id}" aria-pressed="${id === current}" ${has ? "" : "disabled"}><img src="${charmSrc(id)}" alt="">${has ? name : "?"}<small>${how}</small></button>`;
      }).join("")}</div>
      <div class="carnet-actions">
        ${won.length ? `<button type="button" data-charm="none">${t("Rien accrocher", "Hang nothing")}</button>` : ""}
        <button type="button" data-action="close">${t("Fermer", "Close")}</button>
      </div></div>`;
    modal.classList.remove("hidden");
  }
  const close = () => modal.classList.add("hidden");
  pendant.addEventListener("click", () => { pendant.blur(); open(); }); // sans focus : Espace reste le frein
  modal.addEventListener("click", (e) => {
    const pick = e.target.closest("[data-charm]");
    if (pick && !pick.disabled) {
      settings.charm = pick.dataset.charm;
      save();
      hang();
      close();
    } else if (e.target === modal || e.target.dataset.action === "close") close();
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  window.addEventListener("solarsys:stamped", () => {
    stick();
    const now = wonCharms();
    const fresh = now.filter((c) => !won.includes(c.id));
    won = now.map((c) => c.id);
    fresh.forEach((c) => {
      settings.charm = c.id; // le nouveau s'accroche tout seul
      notify(charmSrc(c.id), `${t("Nouveau pendentif", "New charm")} : ${c.name}`);
    });
    if (fresh.length) { save(); hang(); }
  });

  stick();
  hang();

  // Balancement : deux ressorts amortis, de côté (virages) et vers nous (accélération)
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const side = { x: 0, v: 0 };
  const back = { x: 0, v: 0 };
  const spring = (s, target, dt) => {
    s.v += ((target - s.x) * 28 - s.v * 1.9) * dt;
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
    // Virage à gauche (lacet croissant) : la force centrifuge le pousse à droite
    spring(side, -turning * 22 + Math.sin(now / 1300) * 1.6, dt);
    spring(back, ship.isBoosting ? 26 : 0, dt);
    pendant.style.transform = `perspective(420px) rotateZ(${side.x.toFixed(2)}deg) rotateX(${(-back.x).toFixed(2)}deg)`;
  }

  return { update };
}
