/**
 * Le spectacle avant et pendant le décollage : tour des environs, oiseaux,
 * vaches normandes (dont Marguerite, qui s'est trompée de pâture) et légendes.
 */
import * as THREE from "three";
import { t as tr } from "./i18n.js";

export const TOUR_SECONDS = 11;
const PAD_TOP = 2.75;
const { smoothstep, lerp } = THREE.MathUtils;

export function buildCow(spotted = true) {
  const cow = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.9, emissive: 0x45433e });
  const brown = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xe8a0a0, roughness: 0.8 });
  const box = (w, h, d, mat, x, y, z, parent = cow) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  box(4.2, 2.1, 2, white, 0, 2.5, 0);
  [-1.6, 1.6].forEach((x) => [-0.65, 0.65].forEach((z) => box(0.45, 1.5, 0.45, white, x, 0.75, z)));
  if (spotted) {
    box(1.3, 1.1, 2.04, brown, -0.9, 2.9, 0);
    box(0.9, 0.9, 2.04, brown, 1.1, 2.1, 0);
    box(1.1, 0.06, 1.2, brown, 0.5, 3.56, 0.2);
  }
  box(1.1, 0.5, 1, pink, -0.7, 1.3, 0);
  box(0.18, 1.6, 0.18, brown, -2.2, 2.4, 0).rotation.z = -0.35;

  const head = new THREE.Group();
  head.position.set(2.1, 3.1, 0);
  box(1.3, 1.3, 1.3, white, 0.5, 0.2, 0, head);
  box(0.55, 0.7, 1.1, pink, 1.35, -0.05, 0, head);
  [-0.8, 0.8].forEach((z) => box(0.35, 0.25, 0.5, brown, 0.25, 0.75, z, head));
  [-0.45, 0.45].forEach((z) => box(0.18, 0.45, 0.18, pink, 0.4, 1.05, z, head));
  [-0.32, 0.32].forEach((z) => box(0.06, 0.2, 0.2, brown, 1.18, 0.45, z, head));
  cow.add(head);
  cow.userData.head = head;
  return cow;
}

function buildBird() {
  const bird = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x1c2430, side: THREE.DoubleSide });
  const wing = (side) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(
      [0.7, 0, 0, -0.6, 0, 0, -0.5, 0, side * 2.4], 3));
    const m = new THREE.Mesh(geo, mat);
    bird.add(m);
    return m;
  };
  bird.userData.wings = [wing(1), wing(-1)];
  return bird;
}

export class LaunchFun {
  constructor(scene, terrainHeight, cathedral) {
    this.cathedral = new THREE.Vector3(cathedral.x, 0, cathedral.z);
    this.bubble = document.getElementById("launch-bubble");
    this.group = new THREE.Group();
    scene.add(this.group);

    // Deux volées autour des flèches, une autour du pas de tir
    this.birds = Array.from({ length: 34 }, (_, i) => {
      const nearPad = i >= 20;
      const bird = buildBird();
      bird.userData.orbit = {
        cx: nearPad ? 0 : cathedral.x,
        cz: nearPad ? 0 : cathedral.z,
        r: nearPad ? 34 + Math.random() * 40 : 18 + Math.random() * 34,
        y: nearPad ? 20 + Math.random() * 24 : 46 + Math.random() * 30,
        a: Math.random() * Math.PI * 2,
        speed: (i % 2 ? 1 : -1) * (0.28 + Math.random() * 0.3),
        flap: 7 + Math.random() * 6,
      };
      this.group.add(bird);
      return bird;
    });

    this.herd = [[-58, -34], [-48, -52], [46, -56], [-20, 66], [62, 30], [-64, 24]].map(([x, z], i) => {
      const cow = buildCow(i % 3 !== 2);
      cow.position.set(x, terrainHeight(x, z), z);
      cow.rotation.y = Math.random() * Math.PI * 2;
      cow.scale.setScalar(1.3);
      this.group.add(cow);
      return cow;
    });

    this.marguerite = buildCow();
    this.group.add(this.marguerite);
    this.reset();
  }

  reset() {
    this.scared = 0;
    this.marguerite.position.set(-12, PAD_TOP, -15);
    this.marguerite.rotation.set(0, -0.7, 0);
    this.marguerite.scale.setScalar(1.6);
    this.marguerite.visible = true;
    this.say("");
  }

  say(text) {
    if (!this.bubble) return;
    if (this.bubble.textContent !== text) this.bubble.textContent = text;
    this.bubble.classList.toggle("hidden", !text);
  }

  /** Caméra du tour : d'abord la cathédrale, puis un 360° qui finit sur le pas de tir. */
  tourCamera(camera, time, endAngle, endDist, endY, endLookY) {
    const c = this.cathedral;
    const toPad = new THREE.Vector3(-c.x, 0, -c.z).normalize();
    const church = new THREE.Vector3(c.x, 0, c.z).addScaledVector(toPad, 104 - time * 4);
    church.y = 20 + time * 3;
    const churchLook = new THREE.Vector3(c.x, 26, c.z);

    const k = smoothstep(time, 3.2, TOUR_SECONDS);
    const angle = endAngle - Math.PI * 2 * (1 - k);
    const swell = Math.sin(k * Math.PI);
    const dist = endDist + swell * 52;
    const orbit = new THREE.Vector3(Math.cos(angle) * dist, lerp(endY, 34, swell), Math.sin(angle) * dist);
    const orbitLook = new THREE.Vector3(0, lerp(endLookY, 8, swell), 0);

    const mix = smoothstep(time, 2.8, 4.8);
    camera.position.lerpVectors(church, orbit, mix);
    camera.lookAt(churchLook.lerp(orbitLook, mix));
  }

  update(dt, { time, t, altY, camera, touring, tourTime }) {
    // Les oiseaux s'égaillent dès l'allumage
    if (t > 0.02) this.scared = Math.min(6, this.scared + dt);
    this.birds.forEach((bird) => {
      const o = bird.userData.orbit;
      o.a += dt * o.speed * (1 + this.scared);
      const r = o.r + this.scared * this.scared * 9;
      bird.position.set(o.cx + Math.cos(o.a) * r, o.y + Math.sin(time * 1.3 + o.r) * 2 + this.scared * 6, o.cz + Math.sin(o.a) * r);
      bird.rotation.y = -o.a - Math.sign(o.speed) * Math.PI / 2;
      const flap = Math.sin(time * o.flap * (this.scared ? 2 : 1)) * 0.7;
      bird.userData.wings[0].rotation.x = -flap;
      bird.userData.wings[1].rotation.x = flap;
    });

    this.herd.forEach((cow, i) => {
      // Elles broutent, puis lèvent la tête pour regarder partir la fusée
      const look = t > 0.02 ? 0.75 : -0.55 + Math.max(0, Math.sin(time * 0.7 + i * 2)) * 0.55;
      const head = cow.userData.head;
      head.rotation.z += (look - head.rotation.z) * Math.min(1, dt * 3);
    });

    const m = this.marguerite;
    if (t > 0.1) {
      // Aspirée par le décollage : elle tourbillonne à côté de la fusée
      const k = smoothstep(t, 0.1, 0.17);
      // À droite de la fusée, quel que soit l'angle de la caméra
      const a = Math.atan2(camera.position.z, camera.position.x);
      const side = camera.aspect < 1 ? 7 : 11;
      m.position.set(
        lerp(-12, Math.sin(a) * side, k),
        Math.max(PAD_TOP, altY - 1 - (1 - k) * 9 + Math.sin(time * 2) * 1.5),
        lerp(-15, -Math.cos(a) * side, k));
      m.rotation.x += dt * 1.6;
      m.rotation.z += dt * 1.1;
      m.visible = t < 0.93;
    } else {
      m.userData.head.rotation.z = t > 0.02 ? 0.75 : Math.sin(time * 1.8) * 0.2;
    }

    let line = "";
    if (touring) {
      if (tourTime < 3.6) line = tr("🔔 Sées sonne les cloches. Personne n'a prévenu les pigeons.", "🔔 The bells of Sées are ringing. Nobody warned the pigeons.");
      else if (tourTime < 7.4) line = tr("🐄 Tiens, Marguerite broute sur le pas de tir.", "🐄 Oh look, Marguerite the cow is grazing on the launch pad.");
      else line = tr("👨‍🌾 « Ça va décoller ? » « P'têt ben qu'oui, p'têt ben qu'non. »", "👨‍🌾 “Will it take off?” “Maybe yes, maybe no.” (Very Norman.)");
    } else if (t > 0.13 && t < 0.46) {
      line = tr("🐄 MEUUUH ! (Marguerite n'avait pas de billet.)", "🐄 MOOOO! (Marguerite did not have a ticket.)");
    } else if (t > 0.62 && t < 0.88) {
      line = tr("🛰️ Première vache normande en orbite. La crémière est inquiète.", "🛰️ First Norman cow in orbit. The dairy is worried.");
    }
    this.say(line);
  }
}
