import * as THREE from "three";

// Chargeur unique des textures de img/gen/. Le matériau garde sa texture actuelle
// (repli) tant que le fichier n'est pas chargé, et la conserve s'il est absent.
const loader = new THREE.TextureLoader();
const cache = new Map();

// Sur mobile, on ménage la mémoire et le forfait
const SMALL_DEVICE = window.matchMedia("(pointer: coarse)").matches;

// Ces images existent en demi-taille dans img/gen/sm/ (tools/build_mobile_images.py) :
// un téléphone télécharge directement la petite, au lieu de réduire la grande
const HAS_SMALL = new Set([
  "andromeda",
  "carina",
  "fornax-a",
  "galaxies-atlas",
  "horizon",
  "pad-concrete",
  "trees-atlas",
  "lmc",
  "milkyway-core",
  "orbit-view",
  "orion",
  "pillars",
  "planets/earth",
  "planets/earth-clouds",
  "planets/earth-night",
  "planets/jupiter",
  "planets/mars",
  "planets/mercury",
  "planets/moon",
  "planets/neptune",
  "planets/saturn",
  "planets/saturn-ring",
  "planets/uranus",
  "planets/venus",
  "skybox",
  "sun",
  "terrain",
  "voyages/callisto",
  "voyages/charon",
  "voyages/dione",
  "voyages/enceladus",
  "voyages/europa",
  "voyages/ganymede",
  "voyages/iapetus",
  "voyages/io",
  "voyages/mimas",
  "voyages/pluto",
  "voyages/rhea",
  "voyages/tethys",
  "voyages/titan",
]);

// Images dont cette visite n'aura pas besoin (le décor normand lors d'une arrivée directe)
const skipped = new Set();
export function skip(names) {
  names.forEach((name) => skipped.add(name));
}

// Téléchargements d'avance, un par un : ils ne disputent jamais le réseau à ce qui est à l'écran
let queue = Promise.resolve();
export function later(load) {
  queue = queue.then(load).catch(() => {});
  return queue;
}

// Les cartes des planètes sont décodées hors du fil principal : leur arrivée ne fige pas l'image
async function decodeAside(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const image = await createImageBitmap(await response.blob(), {
    imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none",
  });
  const tex = new THREE.Texture(image);
  tex.flipY = false; // déjà retournée
  return tex;
}

function fetchTexture(name) {
  if (skipped.has(name)) return Promise.resolve(null);
  if (!cache.has(name)) {
    const url = `img/gen/${SMALL_DEVICE && HAS_SMALL.has(name) ? "sm/" : ""}${name}.webp`;
    const load = /^(planets|voyages)\//.test(name) ? decodeAside(url).catch(() => loader.loadAsync(url)) : loader.loadAsync(url);
    cache.set(name, load.catch(() => null));
  }
  return cache.get(name);
}

// Télécharge d'avance une liste d'images en signalant l'avancement (les absentes comptent aussi)
export function preload(names, onProgress) {
  let done = 0;
  return Promise.all(names.map((name) => fetchTexture(name).then(() => onProgress?.(++done / names.length))));
}

export async function loadGen(name, { color = true, repeat = null } = {}) {
  const base = await fetchTexture(name);
  if (!base) return null;
  const tex = base.clone();
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

export async function upgrade(material, prop, name, options, onDone) {
  const tex = await loadGen(name, options);
  if (!tex) return null;
  material[prop] = tex;
  material.needsUpdate = true;
  if (onDone) onDone(tex);
  return tex;
}

// Charge la version img/gen/ ; l'ancien fichier n'est téléchargé que si elle manque
export async function loadWithFallback(name, oldPath, options = {}) {
  const tex = await loadGen(name, options);
  if (tex) return { tex, old: false };
  const fallback = await loader.loadAsync(oldPath).catch(() => null);
  if (!fallback) return null;
  if (options.color !== false) fallback.colorSpace = THREE.SRGBColorSpace;
  fallback.anisotropy = 8;
  return { tex: fallback, old: true };
}
