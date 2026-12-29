/**
 * Après le décollage, le vaisseau reste en orbite autour de la Terre.
 * La première commande (clavier, manette tactile, glissement, saut) rend la main au pilote.
 */
import * as THREE from "three";

const PILOT_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyR", "KeyF", "KeyC",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];
const SPEED = 0.07; // radians par seconde : un tour en une minute et demie

export function createOrbit(ship) {
  let wanted = false;
  let angle = null; // null tant que l'orbite n'a pas commencé
  let yaw = 0;
  let pitch = 0;

  const stop = () => {
    wanted = false;
    angle = null;
  };

  return {
    get active() { return wanted; },
    start() {
      wanted = true;
      angle = null;
    },
    stop,
    /** À appeler après ship.update() et avant la caméra ; earth : la planète, une fois chargée. */
    step(dt, earth, camera) {
      if (!wanted || !earth) return;
      // La souris ou le doigt ont tourné le vaisseau, une touche est enfoncée ou un saut part
      const taken = ship.isWarping || ship.course || PILOT_KEYS.some((code) => ship.keys.has(code)) || Object.values(ship.axes).some(Boolean)
        || (angle !== null && (ship.yaw !== yaw || ship.pitch !== pitch));
      if (taken) return stop();

      const center = earth.mesh.position;
      if (angle === null) {
        angle = Math.atan2(-center.z, -center.x) + 0.7; // on part du côté éclairé
        ship.snapCamera = true;
        ship._camShipPos = null;
      }
      angle += SPEED * dt;

      const distance = earth.visualRadius * 3.4;
      const flat = distance * 0.97;
      ship.group.position.set(Math.cos(angle) * flat, distance * 0.24, Math.sin(angle) * flat).add(center);
      // La Terre reste devant, un peu de côté et au-dessus du vaisseau. Sur un écran étroit, bien en face.
      const side = camera.aspect < 1 ? 0 : 0.34;
      const x = -Math.cos(angle);
      const z = -Math.sin(angle);
      yaw = Math.atan2(-x, -z) - side;
      pitch = -Math.asin(0.24) - 0.14;
      ship.yaw = yaw;
      ship.pitch = pitch;
      ship.velocity.set(0, 0, 0);
      ship.updateTransform();
    },
  };
}
