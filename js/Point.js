// Vu de loin, un astre n'est plus qu'un point brillant : ce repère garde la même taille à l'écran.
import * as THREE from "three";

let texture = null;
function dotTexture() {
  if (texture) return texture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.2, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.22)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return (texture = new THREE.CanvasTexture(c));
}

const at = new THREE.Vector3();

/** size : part de la hauteur de l'écran ; radius : rayon réel de l'astre, en unités. */
export function createDot(color, size, radius) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture(), color, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: false,
  }));
  sprite.scale.set(size, size, 1);
  /** Le point s'efface quand l'astre devient assez gros pour être vu lui-même. */
  sprite.userData.update = (camera, limit = Infinity) => {
    const distance = sprite.getWorldPosition(at).distanceTo(camera.position);
    const apparent = radius / distance;
    sprite.material.opacity = distance > limit ? 0 : 1 - THREE.MathUtils.smoothstep(apparent, size * 0.12, size * 0.5);
    sprite.visible = sprite.material.opacity > 0.01;
  };
  return sprite;
}
