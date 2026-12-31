/**
 * Hors ligne : le navigateur garde ce qui a été vu (sw.js). Installé comme une application,
 * le simulateur télécharge aussi le reste, un fichier à la fois, pour voler partout sans réseau.
 */
const CODE = new URL("../", import.meta.url).pathname; // /v/<empreinte>/ sur le site construit
const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let worker = null;

/** Fait garder ce qui a été chargé avant que sw.js ne soit prêt (relu dans le cache du navigateur). */
export function announceSeen() {
  const seen = performance.getEntriesByType("resource").map((entry) => new URL(entry.name))
    .filter((url) => url.origin === location.origin).map((url) => url.pathname);
  worker?.postMessage({ code: CODE, paths: [...new Set([location.pathname, ...seen])] });
}

export async function setupOffline() {
  if (!("serviceWorker" in navigator) || !CODE.startsWith("/v/")) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    worker = (await navigator.serviceWorker.ready).active;
    announceSeen();
    if (!installed() || navigator.connection?.saveData) return;
    const lists = await fetch(`${CODE}hors-ligne.json`).then((response) => response.json());
    const phone = window.matchMedia("(pointer: coarse)").matches;
    worker.postMessage({ paths: phone ? lists.phone : lists.computer });
  } catch (error) {
    console.warn("Mode hors ligne indisponible :", error);
  }
}
