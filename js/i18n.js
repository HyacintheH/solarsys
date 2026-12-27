// Langue de la page : <html lang="en"> pour /en/, français sinon
export const LANG = document.documentElement.lang === "en" ? "en" : "fr";
export const LOCALE = LANG === "en" ? "en-GB" : "fr-FR";

export const t = (fr, en) => (LANG === "en" ? en : fr);

const FR_NAMES = {
  sun: "Soleil", mercury: "Mercure", venus: "Vénus", earth: "Terre", moon: "Lune", mars: "Mars",
  jupiter: "Jupiter", saturn: "Saturne", uranus: "Uranus", neptune: "Neptune", pluto: "Pluton",
  europa: "Europe", ganymede: "Ganymède", enceladus: "Encelade", tethys: "Téthys", dione: "Dioné",
  rhea: "Rhéa", iapetus: "Japet", titania: "Titania", oberon: "Obéron", triton: "Triton",
  deimos: "Déimos", io: "Io", umbriel: "Umbriel", charon: "Charon",
};

// Nom affiché d'un astre (l'identifiant des données reste en anglais)
export function bodyName(id) {
  const name = id.charAt(0).toUpperCase() + id.slice(1);
  return LANG === "fr" ? FR_NAMES[id.toLowerCase()] || name : name;
}

// Fiches traduites (data/i18n-en.json), chargées seulement en anglais
export async function loadTranslations() {
  if (LANG !== "en") return null;
  return fetch("data/i18n-en.json").then((r) => r.json()).catch(() => null);
}
