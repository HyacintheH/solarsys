/**
 * Lettres affichées pour les touches de pilotage. Le pilotage lit la position des touches (e.code),
 * identique sur tous les claviers : seul le nom imprimé dessus change (Z en AZERTY, W en QWERTY).
 * Sources, de la plus sûre à la moins sûre : disposition donnée par le navigateur (Chrome, Edge),
 * touches déjà enfoncées (Firefox, Safari), langue du navigateur.
 */
const CLE = "solarsys-touches";
const lues = (() => {
  try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; }
})();

const CODES = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyF", "KeyV"];
const azerty = /^fr(-(FR|BE))?$/i.test(navigator.language || "");
const DEFAUT = { KeyW: azerty ? "Z" : "W", KeyA: azerty ? "Q" : "A", KeyS: "S", KeyD: "D", KeyE: "E", KeyF: "F", KeyV: "V" };
let disposition = null;

export const touche = (code) => disposition?.get(code)?.toUpperCase() || lues[code] || DEFAUT[code];

/** Met à jour les <kbd data-code="…"> de la page. */
function afficher() {
  document.querySelectorAll("kbd[data-code]").forEach((k) => { k.textContent = touche(k.dataset.code); });
}

const lire = () => navigator.keyboard?.getLayoutMap?.()
  .then((carte) => { disposition = carte; afficher(); })
  .catch(() => { /* refusé (page encadrée) : les touches enfoncées prendront le relais */ });

afficher();
lire();
navigator.keyboard?.addEventListener?.("layoutchange", lire);
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !CODES.includes(e.code) || !/^[a-z]$/i.test(e.key)) return;
  const lettre = e.key.toUpperCase();
  if (lues[e.code] === lettre) return;
  lues[e.code] = lettre;
  try { localStorage.setItem(CLE, JSON.stringify(lues)); } catch { /* sans stockage, retenu le temps de la visite */ }
  afficher();
});
