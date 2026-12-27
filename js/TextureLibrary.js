import * as THREE from "three";

// Chargeur unique des textures de img/gen/. Le matériau garde sa texture actuelle
// (repli) tant que le fichier n'est pas chargé, et la conserve s'il est absent.
const loader = new THREE.TextureLoader();
const cache = new Map();

function fetchTexture(name) {
  if (!cache.has(name)) {
    cache.set(
      name,
      loader.loadAsync(`img/gen/${name}.webp`).catch(() => null)
    );
  }
  return cache.get(name);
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
