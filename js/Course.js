/**
 * Fixer un cap : clic droit (ou appui long) sur une destination du menu. Le vaisseau s'oriente
 * et garde le nez dessus ; le pilote n'a plus qu'à avancer. Tourner soi-même rend la barre.
 */
import * as THREE from "three";
import { t } from "./i18n.js";

const LONG_PRESS = 550; // ms

export function setupCourse({ ship, find, begin }) {
  const menu = document.getElementById("planet-menu");
  const panel = document.createElement("div");
  panel.id = "course-panel";
  panel.className = "hidden";
  panel.setAttribute("role", "status");
  panel.innerHTML = `<span></span><button type="button" aria-label="${t("Annuler le cap", "Cancel course")}">×</button>`;
  document.getElementById("world").appendChild(panel);

  let current = null; // { button, destination }
  let hideTimer;
  const say = (text, seconds = 0) => {
    clearTimeout(hideTimer);
    panel.querySelector("span").textContent = text;
    panel.classList.remove("hidden");
    if (seconds) hideTimer = setTimeout(() => panel.classList.add("hidden"), seconds * 1000);
  };

  const release = () => {
    if (!ship.course) return;
    ship.course = null;
    panel.classList.add("hidden");
  };

  function set(button) {
    if (ship.isWarping || document.body.classList.contains("scripted")) return;
    const destination = find(button);
    if (!destination) return;
    current = { button, destination };
    ship.course = { aim: new THREE.Vector3(), left: Infinity, release };
    begin(destination);
    const compact = document.body.classList.contains("compact");
    say(`🧭 ${t("Cap sur", "Course set for")} ${destination.target.name} · ${compact
      ? t("garde le doigt sur Avancer ou Turbo", "hold Go or Boost")
      : t("va tout droit, Maj pour le turbo", "fly straight, Shift to boost")}`);
  }

  panel.querySelector("button").addEventListener("click", () => { release(); panel.classList.add("hidden"); });

  const buttonOf = (e) => e.target.closest?.(".planet-btn, .poi-btn");
  let lastSet = 0;
  let swallow = false; // le clic qui suit un appui long ne doit pas lancer l'hyperespace
  const choose = (button) => {
    if (performance.now() - lastSet < 800) return; // Android envoie aussi « contextmenu » pour l'appui long
    lastSet = performance.now();
    set(button);
  };
  menu.addEventListener("contextmenu", (e) => {
    const button = buttonOf(e);
    if (!button) return;
    e.preventDefault();
    choose(button);
  });
  let timer;
  menu.addEventListener("pointerdown", (e) => {
    swallow = false;
    clearTimeout(timer);
    const button = e.pointerType !== "mouse" && buttonOf(e);
    if (button) timer = setTimeout(() => { swallow = true; navigator.vibrate?.(30); choose(button); }, LONG_PRESS);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((type) => menu.addEventListener(type, () => clearTimeout(timer)));
  menu.addEventListener("scroll", () => clearTimeout(timer), { passive: true });
  menu.addEventListener("click", (e) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // Sur ordinateur, l'infobulle rappelle les deux façons d'y aller
  menu.querySelectorAll(".planet-btn, .poi-btn").forEach((button) => {
    const name = button.title || button.textContent.trim();
    button.title = `${name}\n${t("Clic : hyperespace · Clic droit : fixer le cap", "Click: hyperspace · Right click: set course")}`;
    button.draggable = false;
  });

  return {
    /** À appeler à chaque image, avant le vaisseau. */
    update(piloting) {
      const heading = ship.course;
      if (!heading) return;
      if (!piloting || ship.isWarping) return release();
      const { target, stop, arrive } = current.destination;
      target.object3D.getWorldPosition(heading.aim);
      heading.left = Math.max(0, heading.aim.distanceTo(ship.group.position) - stop);
      if (heading.left > Math.max(8, stop * 0.04)) return;
      release();
      ship.velocity.set(0, 0, 0);
      ship.docked = true;
      ship.lookAt(heading.aim);
      say(`🧭 ${t("Arrivé", "Arrived")} : ${target.name}`, 4);
      arrive();
    },
    /** Destination suivante ou précédente du menu (croix de la manette). */
    cycle(step) {
      const all = [...menu.querySelectorAll(".planet-btn, .poi-btn")];
      const from = current ? all.indexOf(current.button) : step > 0 ? -1 : all.length;
      set(all[(from + step + all.length) % all.length]);
    },
    jump: () => current?.button.click(),
  };
}
