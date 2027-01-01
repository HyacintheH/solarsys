/**
 * Relief à cratères partagé par les petits corps de Kuiper (img/gen/kuiper/relief.webp, tools/relief_kuiper.py).
 * Les ombres viennent des pentes, donc de la vraie direction du Soleil : rien n'est peint sur l'image.
 */
import * as THREE from "three";

let pending = null;

async function build() {
  const image = new Image();
  image.crossOrigin = "anonymous"; // lisible aussi quand l'image vient d'un autre domaine (aperçus)
  image.src = "img/gen/kuiper/relief.webp";
  await image.decode();
  const n = matchMedia("(pointer: coarse)").matches ? 512 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, n * 2, n * 2);
  const { data } = ctx.getImageData(0, 0, n * 2, n * 2);
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      const top = (y * n * 2 + x) * 4;
      const low = ((y + n) * n * 2 + x) * 4;
      out[o] = data[top];
      out[o + 1] = data[top + n * 4];
      out[o + 2] = data[low];
      out[o + 3] = data[low + n * 4];
    }
  }
  const tex = new THREE.DataTexture(out, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Un échec n'est pas définitif : l'arrêt suivant réessaie
export const loadRelief = () => (pending ||= build().catch((error) => {
  console.warn("Relief de Kuiper indisponible :", error);
  pending = null;
  return null;
}));

/** relief(p, poids, pente) : p compté en carreaux ; rend (teinte autour de 0, hauteur de 0 à 1). */
export const RELIEF = `
  uniform sampler2D uRelief;
  vec3 axes(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
  vec2 relief(vec3 p, vec3 w, out vec3 slope) {
    vec4 x = texture2D(uRelief, p.zy);
    vec4 y = texture2D(uRelief, p.xz + 0.37);
    vec4 z = texture2D(uRelief, p.xy + 0.71);
    slope = (w.x * vec3(0.0, x.g - 0.5, x.r - 0.5) + w.y * vec3(y.r - 0.5, 0.0, y.g - 0.5) + w.z * vec3(z.r - 0.5, z.g - 0.5, 0.0)) * 2.4;
    return vec2(x.b * w.x + y.b * w.y + z.b * w.z - 0.5, x.a * w.x + y.a * w.y + z.a * w.z);
  }
  vec3 tilt(vec3 n, vec3 slope) { return normalize(n - (slope - n * dot(slope, n))); }`;
