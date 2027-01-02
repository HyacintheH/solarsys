/**
 * Carnet de vol : un tampon par destination visitée, et un diplôme de Commandant
 * quand ils sont tous réunis.
 * Pour ajouter un élément : son id dans PLACES ou EXTRAS, son image img/gen/carnet/<id>.webp. La progression reste dans le navigateur du visiteur.
 */
import { t, LOCALE, bodyName } from "./i18n.js";

const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
const PLACES = ["voyager-1", "orion-nebula", "pillars-of-creation", "andromeda", "m87-black-hole", "crab-nebula", "trappist-1", "halley"];
// Deuxième double page : les ajouts depuis la création du carnet
const EXTRAS = ["pluto", "lagrange-l2", "carina-nebula", "milky-way-core", "large-magellanic-cloud", "fornax-a", "deep-field", "wormhole", "marguerite", "proxima", "kepler-90", "hd-100546", "ton-618", "didymos"];
// Troisième double page : une étoile de chaque type
const STARS = ["epsilon-eridani", "sirius", "blue-dwarf", "luhman-16", "kapteyn", "alcyone", "aldebaran", "rigel",
  "betelgeuse", "vy-canis-majoris", "gamma-velorum", "rx-j1856", "psr-b1257", "sgr-1806-20", "cygnus-x-1", "hess-j1731"];
// Quatrième double page : les voyages commentés suivis jusqu'au bout (js/Voyage.js)
const JOURNEYS = {
  "voyage-planetes": t("Voyage : les planètes", "Journey: the planets"),
  "voyage-saturne": t("Voyage : lunes de Saturne", "Journey: moons of Saturn"),
  "voyage-jupiter": t("Voyage : lunes de Jupiter", "Journey: moons of Jupiter"),
  "voyage-kuiper": t("Voyage : ceinture de Kuiper", "Journey: the Kuiper Belt"),
};
// En face : Mars au ras du sol, et les robots à qui l'on a fait coucou (js/SurvolMars.js)
const MARTIANS = {
  "mars-survol": t("Survol de Mars", "Mars flyover"), curiosity: "Curiosity", perseverance: "Perseverance", opportunity: "Opportunity",
  spirit: "Spirit", sojourner: "Sojourner", insight: "InSight", zhurong: "Zhurong",
};
export const ALL = [...PLANETS, ...PLACES, ...EXTRAS, ...STARS, ...Object.keys(JOURNEYS), ...Object.keys(MARTIANS)];
export const ALL_PLANETS = PLANETS;
const SPREADS = [[PLANETS, PLACES], [EXTRAS.slice(0, 8), EXTRAS.slice(8, 16)], [STARS.slice(0, 8), STARS.slice(8, 16)], [Object.keys(JOURNEYS), Object.keys(MARTIANS)]];
/** Tampons qui ne viennent pas d'une simple approche (trou de ver, Marguerite). */
export const stamp = (id) => window.dispatchEvent(new CustomEvent("solarsys:stamp", { detail: id }));
const KEY = "solarsys-carnet";
export const stampSrc = (id) => `img/gen/carnet/${id}.webp`;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(Object.entries(saved).filter(([id]) => ALL.includes(id)));
  } catch { return {}; }
}

const stamps = load();
/** Tampons obtenus, du plus ancien au plus récent. */
export const earned = () => Object.keys(stamps).sort((a, b) => stamps[a] - stamps[b]);

// Annonces en bas à droite, l'une après l'autre
const queue = [];
let toast = null;
let hideTimer = null;
function next() {
  const notice = queue.shift();
  hideTimer = null;
  toast.classList.toggle("hidden", !notice);
  if (!notice) return;
  toast.innerHTML = `<img src="${notice.src}" alt=""><span>${notice.text}</span>`;
  hideTimer = setTimeout(next, 4000);
}
export function notify(src, text) {
  queue.push({ src, text });
  if (toast && !hideTimer) next();
}

let pois = [];
export const nameOf = (id) => {
  if (id === "wormhole") return t("Trou de ver", "Wormhole");
  if (id === "marguerite") return "Marguerite";
  if (JOURNEYS[id] || MARTIANS[id]) return JOURNEYS[id] || MARTIANS[id];
  return pois.find((p) => p.data.id === id)?.data.name || bodyName(id);
};

export function setupCarnet(ctx) {
  pois = ctx.pois;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-carnet";
  document.getElementById("explore-bar").appendChild(button);

  const modal = document.createElement("div");
  modal.id = "carnet-modal";
  modal.className = "card-modal hidden";
  toast = document.createElement("div");
  toast.id = "carnet-toast";
  toast.className = "hidden";
  toast.setAttribute("role", "status");
  document.getElementById("world").append(modal, toast);

  const count = () => Object.keys(stamps).length;
  const refresh = () => {
    button.innerHTML = `📔 <span>${t("Carnet", "Logbook")} ${count()}/${ALL.length}</span><b>${count()}</b>`;
  };
  let spread = 0;

  const page = (ids) => ids.map((id) => stamps[id]
    ? `<figure class="stamp"><img src="${stampSrc(id)}" alt=""><figcaption>${nameOf(id)}<small>${new Date(stamps[id]).toLocaleDateString(LOCALE)}</small></figcaption></figure>`
    : `<figure class="stamp empty"><i>?</i><figcaption>${nameOf(id)}</figcaption></figure>`).join("");

  const open = () => {
    const done = count() === ALL.length;
    modal.innerHTML = `<div class="card-box carnet-box">
      <h2>${t("Carnet de vol", "Flight logbook")} · ${count()}/${ALL.length}</h2>
      <div class="logbook">${SPREADS[spread].map((ids) => `<div class="logbook-page">${page(ids)}</div>`).join("")}</div>
      <p>${done
        ? t("Carnet complet : te voilà Commandant de SolarSys !", "Logbook complete: you are now a SolarSys Commander!")
        : t("Explore pour obtenir les tampons : destinations, voyages commentés, robots de Mars, trou de ver… et Marguerite.", "Explore to earn stamps: destinations, guided journeys, the robots on Mars, the wormhole… and Marguerite.")}</p>
      <div class="carnet-actions">
        <button type="button" data-action="turn">${spread === SPREADS.length - 1 ? t("← Première page", "← First page") : t("Pages suivantes →", "Next pages →")}</button>
        ${done ? `<button type="button" data-action="diploma">${t("Mon diplôme", "My diploma")}</button>` : ""}
        <button type="button" data-action="close">${t("Fermer", "Close")}</button>
      </div>
    </div>`;
    modal.classList.remove("hidden");
  };
  const close = () => modal.classList.add("hidden");

  const diploma = async () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 1500;
    const g = c.getContext("2d");
    g.fillStyle = "#f4ecd8";
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#1d2b4a";
    g.lineWidth = 10;
    g.strokeRect(30, 30, c.width - 60, c.height - 60);
    g.textAlign = "center";
    g.fillStyle = "#1d2b4a";
    g.font = "bold 74px Georgia, serif";
    g.fillText(t("Commandant de SolarSys", "SolarSys Commander"), 600, 170);
    g.font = "34px Georgia, serif";
    g.fillText(t(`Les ${ALL.length} tampons du carnet sont réunis.`, `All ${ALL.length} logbook stamps have been collected.`), 600, 250);
    const images = await Promise.all(ALL.map((id) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = stampSrc(id);
    })));
    g.globalCompositeOperation = "multiply";
    const columns = Math.ceil(Math.sqrt(images.length));
    const cell = 1100 / columns;
    images.forEach((img, i) => g.drawImage(img, 50 + cell * 0.05 + (i % columns) * cell, 300 + Math.floor(i / columns) * (1020 / Math.ceil(images.length / columns)), cell * 0.9, cell * 0.9));
    g.globalCompositeOperation = "source-over";
    g.font = "30px Georgia, serif";
    g.fillText(new Date().toLocaleDateString(LOCALE), 600, 1370);
    g.fillText("solarsys.netlify.app", 600, 1420);
    const link = document.createElement("a");
    link.download = "diplome-commandant-solarsys.png";
    link.href = c.toDataURL("image/png");
    link.click();
  };

  button.addEventListener("click", open);
  modal.addEventListener("click", (e) => {
    const action = e.target.dataset?.action;
    if (e.target === modal || action === "close") close();
    if (action === "turn") { spread = (spread + 1) % SPREADS.length; open(); }
    if (action === "diploma") diploma().catch((err) => console.warn("Diplôme indisponible:", err));
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  const award = (id) => {
    stamps[id] = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(stamps)); } catch { /* stockage indisponible : le carnet vit le temps de la visite */ }
    refresh();
    notify(stampSrc(id), count() === ALL.length
      ? t("Carnet complet ! Va chercher ton diplôme.", "Logbook complete! Go get your diploma.")
      : `${t("Nouveau tampon", "New stamp")} : ${nameOf(id)}`);
    window.dispatchEvent(new CustomEvent("solarsys:stamped"));
  };

  window.addEventListener("solarsys:stamp", (e) => { if (ALL.includes(e.detail) && !stamps[e.detail]) award(e.detail); });

  refresh();
  // Deux fois par seconde suffisent ; pendant un saut, on ne fait que passer
  setInterval(() => {
    if (document.hidden || document.body.classList.contains("launching") || ctx.ship?.isWarping || document.body.classList.contains("scripted")) return;
    const here = ctx.position();
    for (const planet of ctx.planets) {
      const id = planet.data.name;
      if (ALL.includes(id) && !stamps[id] && here.distanceTo(planet.mesh.position) < Math.max(300, planet.visualRadius * 16)) return award(id);
    }
    // La plus proche seulement : la zone d'un très grand système peut en recouvrir une autre
    let near = null;
    let best = Infinity;
    for (const poi of ctx.pois) {
      const d = here.distanceTo(poi.mesh.position);
      if (d < poi.interactionRadius && d < best) { best = d; near = poi.data.id; }
    }
    if (near && ALL.includes(near) && !stamps[near]) award(near);
  }, 500);
}
