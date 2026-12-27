/**
 * Téléphones et petits écrans : commandes de vol tactiles et menu repliable.
 */
import { t } from "./i18n.js";

const PAD = [
  ["pad-left", [["KeyW", "▲", "Accélérer", "Forward"], ["KeyS", "▼", "Reculer", "Reverse"], ["Space", "■", "Freiner", "Brake"]]],
  ["pad-right", [["KeyE", "⤒", "Monter", "Up"], ["KeyF", "⤓", "Descendre", "Down"], ["ShiftLeft", "⚡", "Turbo", "Boost"]]],
];

export function setupMobile(spaceship) {
  const world = document.getElementById("world");
  const query = window.matchMedia("(max-width: 820px), (max-height: 500px), (pointer: coarse)");
  const apply = () => {
    document.body.classList.toggle("compact", query.matches);
    document.body.classList.remove("menu-open");
    // Pas de touche Entrée sur un téléphone
    const observe = document.getElementById("btn-open-poi");
    if (observe) observe.textContent = query.matches ? t("OBSERVER", "OBSERVE") : t("OBSERVER [ENTRÉE]", "OBSERVE [ENTER]");
  };
  query.addEventListener("change", apply);
  apply();

  const menu = document.createElement("button");
  menu.id = "btn-menu";
  menu.type = "button";
  menu.textContent = "☰";
  menu.setAttribute("aria-label", "Menu");
  menu.addEventListener("click", () => document.body.classList.toggle("menu-open"));
  world.appendChild(menu);
  world.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#btn-menu, #btn-sound-toggle, #btn-credits, #btn-about, #btn-releases, #btn-lang, #btn-blog")) {
      document.body.classList.remove("menu-open");
    }
  });

  PAD.forEach(([id, buttons]) => {
    const group = document.createElement("div");
    group.id = id;
    group.className = "touch-pad";
    buttons.forEach(([code, icon, fr, en]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = icon;
      b.setAttribute("aria-label", t(fr, en));
      const press = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        spaceship.keys.add(code);
      };
      const release = () => spaceship.keys.delete(code);
      b.addEventListener("pointerdown", press);
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((evt) => b.addEventListener(evt, release));
      b.addEventListener("contextmenu", (e) => e.preventDefault());
      group.appendChild(b);
    });
    world.appendChild(group);
  });
}
