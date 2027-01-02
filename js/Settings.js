/**
 * Réglages du visiteur, gardés dans son navigateur : visée inversée, commandes tactiles, finesse de l'image, état de la manette, visite guidée.
 */
import { t } from "./i18n.js";
import { touche } from "./Clavier.js";

const KEY = "solarsys-reglages";
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};
export const settings = { invertY: false, ...load() };
export const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sans stockage, le réglage vit le temps de la visite */ }
};

const applyPads = () => document.body.classList.toggle("full-pads", Boolean(settings.fullPads));

export function setupSettings({ quality, gamepadName, startTour }) {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-settings";
  button.innerHTML = `⚙️<span>${t("Réglages", "Settings")}</span>`;
  button.title = t("Réglages", "Settings");
  button.setAttribute("aria-label", button.title);
  document.getElementById("explore-bar").appendChild(button);
  const modal = document.createElement("div");
  modal.id = "settings-modal";
  modal.className = "card-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", button.title);
  document.getElementById("world").appendChild(modal);
  applyPads();
  const close = () => modal.classList.add("hidden");

  const open = () => {
    const pad = gamepadName();
    const row = (key, action) => `<tr><th>${key}</th><td>${action}</td></tr>`;
    modal.innerHTML = `<div class="card-box settings-box">
      <h2>${t("Réglages", "Settings")}</h2>
      <label class="settings-toggle"><input type="checkbox" data-key="invertY" ${settings.invertY ? "checked" : ""}>
        <span><strong>${t("Inverser la vue verticale", "Invert vertical look")}</strong>${t("Souris, doigt et manette : tirer vers le bas fait lever le nez", "Mouse, finger and controller: pulling down raises the nose")}</span></label>
      <label class="settings-toggle touch-only"><input type="checkbox" data-key="fullPads" ${settings.fullPads ? "checked" : ""}>
        <span><strong>${t("Toutes les commandes de vol", "All flight controls")}</strong>${t("Six boutons au lieu de deux : reculer, freiner, monter et descendre en plus", "Six buttons instead of two: reverse, brake, climb and descend as well")}</span></label>
      <label class="settings-toggle"><span><strong>${t("Finesse de l'image", "Image sharpness")}</strong>${t("Automatique : la plus belle, allégée seulement si l'affichage saccade", "Automatic: the sharpest, lowered only if the display stutters")}</span>
        <select>${[["auto", t("Automatique", "Automatic")], ["max", t("Maximale", "Maximum")], ["light", t("Légère", "Light")]]
          .map(([value, name]) => `<option value="${value}" ${(settings.quality || "auto") === value ? "selected" : ""}>${name}</option>`).join("")}</select></label>
      <h3>⌨️ ${t("Clavier", "Keyboard")}</h3>
      <p>${t("AZERTY, QWERTY ou autre : les touches sont reconnues à leur place, il n'y a rien à régler.", "AZERTY, QWERTY or other: keys are recognised by their position, there is nothing to set.")}</p>
      <table>
        ${row(`${touche("KeyW")} / ${touche("KeyS")}`, t("Avancer, reculer", "Forward, reverse"))}
        ${row(`${touche("KeyA")} / ${touche("KeyD")} · ← →`, t("Tourner", "Turn"))}
        ${row("↑ / ↓", t(`Monter, descendre (ou ${touche("KeyE")} / ${touche("KeyF")})`, `Climb, descend (or ${touche("KeyE")} / ${touche("KeyF")})`))}
        ${row(t("Maj", "Shift"), t("Turbo", "Boost"))}
        ${row(t("Espace", "Space"), t("Freiner", "Brake"))}
      </table>
      <h3>🎮 ${t("Manette ou joystick", "Controller or joystick")}</h3>
      <p>${pad ? `${t("Détecté", "Detected")} : <strong></strong>` : t("Branche-la, puis appuie sur un de ses boutons : elle est reconnue toute seule.", "Plug it in, then press one of its buttons: it is detected automatically.")}</p>
      <table>
        ${row(t("Stick gauche", "Left stick"), t("Orienter le vaisseau", "Steer the ship"))}
        ${row(t("Stick droit", "Right stick"), t("Monter, descendre", "Climb, descend"))}
        ${row("RT / LT", t("Avancer, reculer", "Forward, reverse"))}
        ${row("RB / LB", t("Turbo, frein", "Boost, brake"))}
        ${row("✚ ◀ ▶", t("Choisir un cap", "Pick a course"))}
        ${row("X / □", t("Saut hyperespace vers ce cap", "Hyperspace jump to that course"))}
        ${row("A / ✕", t("Action proposée à l'écran", "Action shown on screen"))}
        ${row("Y / △", t("Changer de vue", "Change view"))}
        ${row("Start", "Pause")}
      </table>
      <p>${t("Joystick de vol : le manche oriente, la gâchette fait avancer, les boutons 2, 3 et 4 donnent le turbo, le frein et la marche arrière.", "Flight stick: the stick steers, the trigger moves you forward, buttons 2, 3 and 4 are boost, brake and reverse.")}</p>
      <div><button type="button" class="card-action" data-do="tour">${t("Visite guidée", "Guided tour")}</button>
      <button type="button" class="card-action" data-do="close">${t("Fermer", "Close")}</button></div></div>`;
    if (pad) modal.querySelector("p strong").textContent = pad;
    modal.querySelectorAll("input[data-key]").forEach((input) => input.addEventListener("change", () => {
      settings[input.dataset.key] = input.checked;
      save();
      applyPads();
    }));
    modal.querySelector("select").addEventListener("change", (e) => quality.choose(e.target.value));
    modal.querySelector('[data-do="tour"]').addEventListener("click", () => { close(); startTour(); });
    modal.querySelector('[data-do="close"]').addEventListener("click", close);
    modal.classList.remove("hidden");
  };
  button.addEventListener("click", open);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  // La manette vient d'être branchée : la liste des commandes se met à jour si elle est ouverte
  window.addEventListener("gamepadconnected", () => { if (!modal.classList.contains("hidden")) open(); });
}
