/**
 * Vol libre dans les anneaux de Saturne : les blocs de Glaces.js apparaissent autour du vaisseau,
 * qui ralentit de lui-même, se pose dans le plan des anneaux et repousse la glace devant lui.
 * Monter ou descendre suffit pour en sortir ; le turbo les traverse.
 */
import * as THREE from "three";
import { ringFieldOf } from "./Glaces.js";

const smooth = THREE.MathUtils.smoothstep;
const CRUISE = 95; // unités par seconde au milieu des blocs

export function setupRingFlight({ planet, ship, camera }) {
  const { inner_radius_km, outer_radius_km } = planet.data.features.rings;
  const inner = planet.scales.radius(inner_radius_km);
  const outer = planet.scales.radius(outer_radius_km);
  const at = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const normal = new THREE.Vector3();
  let field = null;
  let here = false;

  const axis = () => normal.set(0, 1, 0).transformDirection(planet.mesh.matrixWorld);
  const beyond = (p) => Math.max(0, inner - Math.hypot(p.x, p.z), Math.hypot(p.x, p.z) - outer);

  function leave() {
    ship.ringGuide = null;
    if (!here) return;
    here = false;
    if (field) field.visible = false;
    planet.ringsMesh.material.userData.nearFade.value = 0;
  }

  return {
    leave,
    /** À appeler avant ship.update : vitesse permise et plan à suivre. */
    guide() {
      ship.ringGuide = null;
      if (ship.isWarping) return;
      planet.mesh.updateWorldMatrix(true, false);
      planet.mesh.worldToLocal(at.copy(ship.group.position));
      const away = Math.hypot(at.y, beyond(at));
      if (away > 900) return;
      ship.ringGuide = {
        speed: CRUISE + away * 2.5,
        normal: axis(), height: at.y,
        hold: 1 - smooth(away, 30, 90),
      };
    },
    /** À appeler quand la caméra est placée. */
    update(dt, piloting) {
      const distance = camera.position.distanceTo(planet.mesh.position);
      if (!field && (distance < outer * 5)) field = ringFieldOf(planet);
      if (!field || distance > outer * 1.3 || (ship.isWarping && ship.warpPhase === "tunnel")) return leave();
      here = true;
      planet.mesh.worldToLocal(eye.copy(camera.position));
      planet.ringsMesh.material.userData.nearFade.value = 1 - smooth(Math.abs(eye.y), 500, 1100);
      // En vue extérieure, c'est aussi le vaisseau qui écarte les blocs, pas seulement la caméra
      planet.mesh.worldToLocal(at.copy(ship.group.position)).sub(eye);
      const outside = piloting && !ship.cockpitView && at.length() < 90;
      field.userData.shield(outside ? at : null);
      field.userData.update(dt, camera, innerHeight * Math.min(devicePixelRatio, 2));
    },
    /** Une place au milieu de la glace, Saturne devant à côté ; et le point à regarder en arrivant. */
    spot() {
      planet.mesh.updateWorldMatrix(true, false);
      const n = axis().clone();
      const sun = planet.mesh.position.clone().negate();
      sun.addScaledVector(n, -sun.dot(n)).normalize();
      const side = new THREE.Vector3().crossVectors(n, sun);
      const turn = THREE.MathUtils.degToRad(62);
      const out = sun.clone().multiplyScalar(Math.cos(turn)).addScaledVector(side, Math.sin(turn));
      const along = new THREE.Vector3().crossVectors(out, n);
      const position = planet.mesh.position.clone().addScaledVector(out, planet.visualRadius * 1.8).addScaledVector(n, 2);
      return { position, look: position.clone().addScaledVector(along, 850).addScaledVector(out, -520) };
    },
  };
}
