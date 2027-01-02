/**
 * L'interface de poche (téléphones et petits écrans) : une barre en bas, deux tiroirs et la carte du lieu.
 * Les boutons existants sont déplacés dans les tiroirs (pas recopiés) : leurs écouteurs restent en place.
 * Sur grand écran, tout retourne à sa place.
 */
import { t } from "./i18n.js";

const ICONS = {
  explorer: '<circle cx="12" cy="12" r="5"></circle><path d="M16.500 9.200c3 .3 5 1 5 2 0 1.700-4.600 3.300-10 3.300S2 13.800 2 12.200c0-.9 1.700-1.600 4.400-1.900"></path>',
  visites: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"></path><rect x="3" y="14" width="4.500" height="6.500" rx="2"></rect><rect x="16.500" y="14" width="4.500" height="6.500" rx="2"></rect>',
  carnet: '<path d="M5 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5z"></path><path d="M8.500 3v18"></path><circle cx="14" cy="10" r="2.500"></circle>',
  plus: '<path d="M4 7h16M4 12h16M4 17h16"></path>',
  croix: '<path d="M6 6l12 12M18 6 6 18"></path>',
  gauche: '<path d="M15 5l-7 7 7 7"></path>',
  droite: '<path d="M9 5l7 7-7 7"></path>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// Le voyage commenté de chaque planète (data/voyages.json)
const JOURNEYS = {
  mercury: "mercure", venus: "venus", earth: "terre", mars: "mars", jupiter: "jupiter",
  saturn: "saturne", uranus: "uranus", neptune: "neptune", pluto: "pluton",
};

// Ce que le tiroir « Plus » accueille, dans l'ordre
const PLUS = [
  ["", ["#explore-bar"]],
  [t("Affichage", "Display"), ["#btn-camera-mode", "#btn-view"]],
  [t("Temps et son", "Time and sound"), ["#date-display", "#btn-pause", "#speed-controls", "#btn-sound-toggle"]],
  [t("Le site", "The website"), ["#btn-blog", "#btn-releases", "#btn-about", "#btn-credits", "#btn-lang"]],
];

/** Ouvre un tiroir (« explorer », « plus ») ou les ferme tous. */
export function openDrawer(name = "") {
  document.body.dataset.tiroir = name;
  document.querySelectorAll("#poche-barre [data-tiroir]").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.tiroir === name)));
}

export function setupPoche({ voyage, ship, reopen }) {
  const world = document.getElementById("world");
  const menu = document.getElementById("planet-menu");
  const panel = document.getElementById("planet-info-panel");
  const make = (tag, id, html = "") => {
    const el = document.createElement(tag);
    if (id) el.id = id;
    el.innerHTML = html;
    return el;
  };
  const press = (what) => document.querySelector(what)?.click();

  // --- La barre ---
  const entry = (name, label, drawer) => `<button type="button" data-entree="${name}" ${drawer ? `data-tiroir="${name}" aria-expanded="false"` : ""}>${icon(name)}<span>${label}</span></button>`;
  const bar = make("nav", "poche-barre",
    entry("explorer", t("Explorer", "Explore"), true) + entry("visites", t("Visites", "Tours"))
    + entry("carnet", t("Carnet", "Logbook")) + entry("plus", t("Plus", "More"), true));
  bar.setAttribute("aria-label", t("Menu", "Menu"));
  bar.addEventListener("click", (e) => {
    const name = e.target.closest("button")?.dataset.entree;
    if (!name) return;
    const drawer = name === "explorer" || name === "plus";
    openDrawer(drawer && document.body.dataset.tiroir !== name ? name : "");
    if (name === "visites") voyage.offer("");
    if (name === "carnet") press("#btn-carnet");
  });

  // Le nombre de tampons, recopié du bouton du carnet
  const logbook = document.getElementById("btn-carnet");
  const badge = make("b");
  bar.querySelector('[data-entree="carnet"]').append(badge);
  const count = () => {
    const n = logbook.querySelector("b")?.textContent || "";
    if (badge.textContent !== n) badge.textContent = n;
    badge.hidden = !Number(n);
  };
  new MutationObserver(count).observe(logbook, { childList: true });
  count();

  // --- Les tiroirs ---
  const veil = make("div", "poche-voile");
  veil.addEventListener("click", () => openDrawer());
  const head = (title) => {
    const el = make("header", "", `<h2>${title}</h2><button type="button" aria-label="${t("Fermer", "Close")}">${icon("croix")}</button>`);
    el.className = "tiroir-tete";
    el.querySelector("button").addEventListener("click", () => openDrawer());
    return el;
  };
  const more = make("section", "poche-plus");
  more.setAttribute("aria-label", t("Plus", "More"));
  more.append(head(t("Plus", "More")));
  const slots = PLUS.map(([title, items]) => {
    if (title) more.append(make("h3", "", title));
    const slot = make("div");
    slot.className = "plus-groupe";
    more.append(slot);
    return [slot, items];
  });
  // Un outil choisi prend la place du tiroir ; les réglages qui se voient sur place le laissent ouvert
  more.addEventListener("click", (e) => {
    if (e.target.closest("#explore-bar button, #btn-camera-mode, #btn-credits, a")) openDrawer();
  });

  menu.prepend(head(t("Où va-t-on ?", "Where to?")));
  // En capture : l'appui long (fixer le cap) arrête le clic, le tiroir doit quand même se fermer
  menu.addEventListener("click", (e) => {
    if (e.target.closest(".planet-btn, .poi-btn, .menu-brand")) openDrawer();
  }, true);
  let before = null;
  menu.addEventListener("pointerdown", () => { before = ship.course; });
  menu.addEventListener("pointerup", () => { if (ship.course && ship.course !== before) openDrawer(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") openDrawer(); });

  // Tout masquer masque aussi la barre : il faut pouvoir revenir
  const back = make("button", "poche-retour", t("Réafficher", "Show again"));
  back.type = "button";
  back.addEventListener("click", () => press("#btn-view"));
  world.append(veil, more, bar, back);

  // --- La carte du lieu : la fiche planète, repliée en bas de l'écran ---
  const step = (name, label) => `<button type="button" class="carte-pas" data-pas="${name}" aria-label="${label}">${icon(name)}</button>`;
  const title = panel.querySelector(".panel-header");
  title.insertAdjacentHTML("afterbegin", step("gauche", t("Précédent", "Previous")));
  panel.querySelector("#close-planet-panel").insertAdjacentHTML("beforebegin", step("droite", t("Suivant", "Next")));
  title.insertAdjacentHTML("afterend", '<p class="carte-type"></p>');
  const actions = make("div", "", `<button type="button" data-do="voyage">${t("Visite guidée", "Guided tour")}</button>
    <button type="button" data-do="age">${t("Ton âge ici", "Your age here")}</button>
    <button type="button" data-do="fiche"></button>`);
  actions.className = "carte-actions";
  panel.append(actions);
  const action = (name) => actions.querySelector(`[data-do="${name}"]`);
  const unfold = (open) => {
    panel.classList.toggle("depliee", open);
    action("fiche").textContent = open ? t("Réduire", "Fold") : t("En savoir plus", "Find out more");
    action("fiche").setAttribute("aria-expanded", String(open));
    panel.scrollTop = 0;
  };
  let journey = "";
  actions.addEventListener("click", (e) => {
    const what = e.target.dataset.do;
    if (what === "fiche") unfold(!panel.classList.contains("depliee"));
    if (what === "voyage") voyage.offer(journey);
    if (what === "age") press("#btn-age");
  });
  // Les voisins, dans l'ordre du menu
  title.addEventListener("click", (e) => {
    const way = e.target.closest("[data-pas]")?.dataset.pas;
    const here = way && menu.querySelector(".system-group .planet-btn.active, .planet-btn.active");
    if (!here) return;
    const all = [...here.closest(".system-group, .menu-group").querySelectorAll(".planet-btn")];
    all[(all.indexOf(here) + (way === "droite" ? 1 : -1) + all.length) % all.length].click();
  });

  // La pastille du haut rouvre la carte du lieu
  document.getElementById("ship-hud").addEventListener("click", () => {
    if (!document.body.classList.contains("cockpit")) reopen();
  });

  // --- Rangement ---
  const places = [];
  const mount = () => {
    if (places.length) return;
    slots.forEach(([slot, items]) => items.forEach((selector) => {
      const el = document.querySelector(selector);
      if (!el) return;
      const marker = document.createComment(selector);
      el.before(marker);
      places.push([marker, el]);
      slot.append(el);
    }));
  };
  const unmount = () => {
    openDrawer();
    while (places.length) {
      const [marker, el] = places.pop();
      marker.replaceWith(el);
    }
  };
  // À bord, le cockpit a emprunté une partie des boutons : on attend qu'il les rende
  const arrange = () => {
    const body = document.body.classList;
    if (!body.contains("cockpit")) body.contains("compact") ? mount() : unmount();
  };
  let compact = document.body.classList.contains("compact");
  let cockpit = false;
  new MutationObserver(() => {
    const now = document.body.classList;
    if (now.contains("compact") === compact && now.contains("cockpit") === cockpit) return;
    compact = now.contains("compact");
    cockpit = now.contains("cockpit");
    arrange();
  }).observe(document.body, { attributeFilter: ["class"] });
  openDrawer();
  arrange();
  unfold(false);

  return {
    /** À chaque nouvelle fiche : elle arrive repliée. */
    place(name) {
      journey = JOURNEYS[name] || "";
      action("voyage").hidden = !journey;
      panel.querySelector(".carte-type").textContent = document.getElementById("info-type").textContent;
      unfold(false);
    },
  };
}
