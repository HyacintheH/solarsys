/**
 * Laisser souffler la page : le démarrage est découpé en petites étapes, pour que l'accueil
 * s'affiche et que ses liens répondent pendant que le simulateur se prépare.
 */

/** Rend la main au navigateur, puis reprend aussitôt. */
export const pause = () => (window.scheduler?.yield ? window.scheduler.yield() : new Promise((resolve) => setTimeout(resolve)));

/** Attend que la page ait été dessinée une fois (ou une seconde, si l'onglet est caché). */
export const firstPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => setTimeout(resolve));
  setTimeout(resolve, 1000);
});

const within = (promise, seconds) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, seconds * 1000))]).catch(() => {});

/**
 * Prépare une scène sans figer la page : effets compilés par la carte graphique en parallèle,
 * puis textures envoyées une par une. `target` : là où la scène sera dessinée (null : l'écran).
 */
export async function warmUp(renderer, scene, camera, target = null) {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target); // les effets diffèrent selon la destination
  let compiled;
  try {
    compiled = renderer.compileAsync(scene, camera);
  } finally {
    renderer.setRenderTarget(previous);
  }
  await within(compiled, 8);
  const textures = new Set();
  scene.traverse((object) => {
    for (const material of [object.material].flat()) {
      if (!material) continue;
      Object.values(material).forEach((value) => value?.isTexture && textures.add(value));
      Object.values(material.uniforms || {}).forEach(({ value }) => value?.isTexture && textures.add(value));
    }
  });
  for (const texture of textures) {
    if (!texture.image || texture.isRenderTargetTexture) continue;
    renderer.initTexture(texture);
    await pause();
  }
}
