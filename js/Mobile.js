/**
 * Téléphones et petits écrans : repérage de l'écran et commandes de vol tactiles.
 * D'office : Avancer et Turbo, le doigt fait le reste. Les six boutons reviennent dans les réglages,
 * et servent toujours aux vols qui en ont besoin (Mars, autres galaxies).
 */
import { t } from "./i18n.js";

const PAD = [
  ["pad-left", [["KeyW", "▲", "Accélérer", "Forward"], ["KeyS", "▼", "Reculer", "Reverse"], ["Space", "■", "Freiner", "Brake"]]],
  ["pad-right", [["KeyE", "⤒", "Monter", "Up"], ["KeyF", "⤓", "Descendre", "Down"], ["ShiftLeft", "⚡", "Turbo", "Boost"]]],
];

const SIMPLE = [
  ["vol-turbo", ["KeyW", "ShiftLeft"], '<path d="M13 2 5 13.500h6L10 22l9-12h-6.500z"></path>', "Turbo", "Boost"],
  ["vol-avancer", ["KeyW"], '<path d="m6 12 6-6 6 6M6 18.500l6-6 6 6"></path>', "Avancer", "Go"],
];

export function setupMobile(spaceship) {
  const world = document.getElementById("world");
  const query = window.matchMedia("(max-width: 820px), (max-height: 500px), (pointer: coarse)");
  const apply = () => {
    document.body.classList.toggle("compact", query.matches);
    // Pas de touche Entrée sur un téléphone
    const observe = document.getElementById("btn-open-poi");
    if (observe) observe.textContent = query.matches ? t("OBSERVER", "OBSERVE") : t("OBSERVER [ENTRÉE]", "OBSERVE [ENTER]");
  };
  query.addEventListener("change", apply);
  apply();

  // Un bouton tenu enfoncé vaut une ou plusieurs touches du clavier
  const hold = (b, codes, after) => {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      spaceship.keys.delete("Space");
      codes.forEach((code) => spaceship.keys.add(code));
    });
    const release = () => {
      if (!spaceship.keys.has(codes[0])) return;
      codes.forEach((code) => spaceship.keys.delete(code));
      after?.();
    };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((evt) => b.addEventListener(evt, release));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  };

  // Sans bouton de frein, lâcher suffit : le vaisseau freine de lui-même
  let braking;
  const coast = () => {
    clearTimeout(braking);
    spaceship.keys.add("Space");
    braking = setTimeout(() => spaceship.keys.delete("Space"), 900);
  };
  SIMPLE.forEach(([id, codes, icon, fr, en]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = id;
    b.className = "vol-simple";
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${t(fr, en)}</span>`;
    hold(b, codes, coast);
    b.addEventListener("pointerdown", () => clearTimeout(braking));
    world.appendChild(b);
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
      hold(b, [code]);
      group.appendChild(b);
    });
    world.appendChild(group);
  });
}
