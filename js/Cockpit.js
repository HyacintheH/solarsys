/**
 * Vue cockpit : on est à bord. La caméra passe en vue subjective et les menus
 * viennent s'installer sur les écrans du tableau de bord.
 * Les éléments sont déplacés (pas recopiés) : leurs écouteurs restent en place.
 */
import { t } from "./i18n.js";
import { setupSouvenirs } from "./Souvenirs.js";

// Image produite par tools/cockpit.py ; false pour revenir au dessin en code
const HAS_ART = true;

// Décalage vertical de la visée : le centre remonte au milieu du pare-brise
const LIFT = 0.17;

// Ce que chaque écran accueille. À bord on va à l'essentiel : liens, outils et aide
// restent dans les autres vues (masqués par cockpit.css).
const SCREENS = [
  { id: "nav", label: t("NAVIGATION", "NAVIGATION"), items: ["#planet-menu"] },
  { id: "flight", label: t("VOL", "FLIGHT"), items: ["#ship-hud"] },
  { id: "systems", label: t("SYSTÈMES", "SYSTEMS"), items: ["#date-display", "#speed-controls", "#btn-pause", "#btn-sound-toggle", "#planet-info-panel"] },
];

// Habillage dessiné en code : repli tant que l'image Gemini n'est pas là
const FALLBACK = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="ck-metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#34425a"/><stop offset=".12" stop-color="#1a2333"/><stop offset="1" stop-color="#05080e"/>
    </linearGradient>
    <linearGradient id="ck-strut" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0a0f19"/><stop offset=".55" stop-color="#27344a"/><stop offset="1" stop-color="#0a0f19"/>
    </linearGradient>
    <radialGradient id="ck-glass" cx=".5" cy=".38" r=".75">
      <stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#ck-glass)"/>
  <path d="M0 0H1600V92L1290 34H310L0 92Z" fill="url(#ck-metal)"/>
  <path d="M0 0H190L70 610H0Z" fill="url(#ck-strut)"/>
  <path d="M1600 0H1410L1530 610H1600Z" fill="url(#ck-strut)"/>
  <path d="M0 560L330 596L520 552H1080L1270 596L1600 560V900H0Z" fill="url(#ck-metal)"/>
  <g fill="none" stroke="#00d2ff" stroke-width="2" opacity=".55">
    <path d="M0 560L330 596L520 552H1080L1270 596L1600 560"/>
    <path d="M190 0L70 610M1410 0L1530 610M310 34H1290"/>
  </g>
  <g fill="#f5b041" opacity=".8">
    <circle cx="700" cy="18" r="4"/><circle cx="760" cy="18" r="4"/><circle cx="820" cy="18" r="4" fill="#00d2ff"/><circle cx="880" cy="18" r="4"/>
  </g>
</svg>`;

export function setupCockpit({ camera, ship, container, onChange }) {
  const root = document.createElement("div");
  root.id = "cockpit";
  root.classList.add("hidden");
  const art = document.createElement("div");
  art.className = "ck-art";
  if (HAS_ART) {
    const img = document.createElement("img");
    img.alt = "";
    img.onerror = () => { art.innerHTML = FALLBACK; };
    img.src = window.innerWidth <= 820 ? "img/gen/sm/cockpit.webp" : "img/gen/cockpit.webp";
    art.appendChild(img);
  } else art.innerHTML = FALLBACK;
  root.appendChild(art);
  const souvenirs = setupSouvenirs({ root, ship });
  // Repère invisible du pare-brise, pour la visite guidée
  const glass = document.createElement("div");
  glass.className = "ck-glass";
  root.appendChild(glass);

  const tabs = document.createElement("div");
  tabs.className = "ck-tabs";
  const console_ = document.createElement("div");
  console_.className = "ck-console";
  const screens = {};
  SCREENS.forEach(({ id, label }) => {
    const screen = document.createElement("section");
    screen.className = "ck-screen";
    screen.id = `ck-${id}`;
    screen.setAttribute("aria-label", label);
    screen.innerHTML = `<header><button type="button" aria-expanded="false" title="${t("Agrandir ou réduire l'écran", "Enlarge or shrink the screen")}">${label}</button></header><div class="ck-body"></div>`;
    // Les écrans dessinés sont petits : un appui sur le titre les projette en grand
    screen.querySelector("header button").addEventListener("click", () => enlarge(screen.classList.contains("big") ? null : screen));
    screens[id] = screen.querySelector(".ck-body");
    console_.appendChild(screen);
    // Sur téléphone, un seul écran à la fois
    const tab = document.createElement("button");
    tab.type = "button";
    tab.textContent = label;
    tab.addEventListener("click", () => show(id));
    tab.dataset.screen = id;
    tabs.appendChild(tab);
  });
  root.append(tabs, console_);
  container.appendChild(root);

  function enlarge(target) {
    console_.querySelectorAll(".ck-screen").forEach((screen) => {
      screen.classList.toggle("big", screen === target);
      screen.querySelector("header button").setAttribute("aria-expanded", String(screen === target));
    });
  }

  function show(id) {
    root.dataset.screen = id;
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.screen === id)));
  }
  show("nav");

  let enabled = false; // choix du joueur
  let mounted = false; // menus installés dans le tableau de bord
  let trip = null; // dernier départ vu : saut ou cap
  const places = []; // pour remettre chaque élément à sa place

  function mount() {
    SCREENS.forEach(({ id, items }) => {
      items.forEach((selector) => {
        const el = document.querySelector(selector);
        if (!el) return;
        const marker = document.createComment(selector);
        el.before(marker);
        places.push([marker, el]);
        screens[id].appendChild(el);
      });
    });
  }

  // Hors des écrans : on doit toujours pouvoir quitter le cockpit, ou revoir sa présentation
  function mountButtons() {
    ["btn-camera-mode", "btn-tour"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const marker = document.createComment(`#${id}`);
      el.before(marker);
      places.push([marker, el]);
      root.appendChild(el);
    });
  }

  function unmount() {
    while (places.length) {
      const [marker, el] = places.pop();
      marker.replaceWith(el);
    }
  }

  // Appelé à chaque image : les jeux et le décollage reprennent la caméra quand ils veulent
  function update() {
    const body = document.body.classList;
    const active = enabled && !body.contains("scripted") && !body.contains("launching");
    if (active !== mounted) {
      mounted = active;
      if (active) {
        mount();
        mountButtons();
      }
      else {
        enlarge(null);
        unmount();
      }
      body.toggle("cockpit", active);
      root.classList.toggle("hidden", !active);
      ship.cockpitView = active;
      ship.snapCamera = true;
      ship.group.visible = true;
      if (!active) {
        camera.clearViewOffset();
        camera.fov = 48;
        camera.updateProjectionMatrix();
      }
      onChange();
    }
    if (!active) return;
    souvenirs.update();
    ship.group.visible = false; // on est dedans
    // Destination choisie (saut ou cap) : l'écran agrandi se range pour dégager le pare-brise
    const departure = ship.warpTarget || ship.course;
    if (departure && departure !== trip) enlarge(null);
    trip = departure;
    const w = container.clientWidth;
    const h = container.clientHeight;
    const y = Math.round(h * LIFT);
    const v = camera.view;
    if (!v || !v.enabled || v.fullWidth !== w || v.fullHeight !== h || v.offsetY !== y) {
      camera.setViewOffset(w, h, 0, y, w, h);
    }
  }

  return {
    set(on) { enabled = on; update(); },
    get enabled() { return enabled; },
    get aboard() { return mounted; },
    show, // l'onglet affiché sur téléphone
    shrink: () => enlarge(null),
    update,
  };
}
