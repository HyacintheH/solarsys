/**
 * Hors ligne et visites suivantes. Tout ce qui a été vu est gardé ; une page ou un texte à jour
 * passe toujours avant la copie. Enregistré par js/HorsLigne.js, sur le site construit seulement.
 */
const CACHE = "solarsys";
const FOREVER = /^\/(v|vendor|fonts)\//; // leur adresse change avec leur contenu
const HEAVY = /^\/(img|audio)\//; // la copie d'abord, la mise à jour derrière

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const keep = async (key, response) => {
  if (response.status === 200 && response.type === "basic") await (await caches.open(CACHE)).put(key, response.clone());
  return response;
};

async function fromNetwork(request, key) {
  const copy = await caches.match(key);
  const network = fetch(request).then((response) => keep(key, response));
  if (!copy) return network;
  // Réseau absent ou à l'agonie : la copie prend le relais
  network.catch(() => {});
  const late = new Promise((resolve) => setTimeout(resolve, 4000, copy));
  return Promise.race([network, late]).catch(() => copy);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || request.headers.has("range")) return;
  const path = url.pathname;
  if (FOREVER.test(path)) {
    event.respondWith(caches.match(path).then((copy) => copy || fetch(request).then((response) => keep(path, response))));
  } else if (HEAVY.test(path)) {
    event.respondWith(caches.match(path).then((copy) => {
      const fresh = fetch(request).then((response) => keep(path, response));
      if (!copy) return fresh;
      event.waitUntil(fresh.catch(() => {}));
      return copy;
    }));
  } else {
    // La page est la même quels que soient ses paramètres (?goto=…)
    event.respondWith(fromNetwork(request, path));
  }
});

// La page annonce ce qu'elle a chargé avant nous, et la version de son code
self.addEventListener("message", (event) => {
  const { paths = [], code } = event.data || {};
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    if (code) {
      for (const request of await cache.keys()) {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith("/v/") && !pathname.startsWith(code)) await cache.delete(request);
      }
    }
    for (const path of paths) {
      if (await cache.match(path)) continue;
      await fetch(path).then((response) => keep(path, response)).catch(() => {});
    }
  })());
});
