/**
 * Le spectacle avant et pendant le décollage : tour des environs, oiseaux,
 * vaches normandes qui cherchent Marguerite (on l'aperçoit dans l'espace) et légendes.
 */
import * as THREE from "three";
import { t as tr } from "./i18n.js";
import { buildCow } from "./Cow.js";

export const TOUR_SECONDS = 11;
const PAD_TOP = 2.75;
const { smoothstep, lerp } = THREE.MathUtils;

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
      const cow = buildCow(i % 3 !== 2, i);
      cow.position.set(x, terrainHeight(x, z), z);
      cow.rotation.y = Math.random() * Math.PI * 2;
      cow.scale.setScalar(1.3);
      this.group.add(cow);
      return cow;
    });

    // Les copines : elles fouillent le pas de tir, le nez au sol
    this.searchers = [[0.05, 19, 1], [1.35, 23, -1], [2.6, 18, 1], [3.9, 22, -1]].map(([angle, radius, dir], i) => {
      const cow = buildCow(i % 2 === 0, i + 1);
      cow.scale.setScalar(1.35);
      cow.userData.search = { angle, radius, dir };
      this.group.add(cow);
      return cow;
    });

    // Marguerite, déjà là-haut : elle n'apparaît qu'en sortant de l'atmosphère
    this.marguerite = buildCow();
    this.group.add(this.marguerite);
    // Toujours dans la scène (intensité seule) : ajouter une lumière en vol ferait recompiler les shaders
    this.lamp = new THREE.PointLight(0xfff2d8, 0, 30, 0);
    this.group.add(this.lamp);
    this.reset();
  }

  reset() {
    this.scared = 0;
    this.walk = 0;
    this.marguerite.visible = false;
    this.lamp.intensity = 0;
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
    const church = new THREE.Vector3(c.x, 0, c.z).addScaledVector(toPad, 142 - time * 4);
    church.y = 24 + time * 3;
    const churchLook = new THREE.Vector3(c.x, 38, c.z);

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

  /** Marguerite traverse le champ en culbutant, puis file au loin. */
  floatMarguerite(t, time, camera) {
    const m = this.marguerite;
    m.visible = t > 0.58 && t < 0.93;
    this.lamp.intensity = m.visible ? 2.2 : 0;
    if (!m.visible) return;
    const k = (t - 0.58) / 0.35;
    const depth = 45 + k * k * 110;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
    const halfW = halfH * camera.aspect;
    camera.updateMatrixWorld();
    m.position.set(
      halfW * lerp(0.8, 0.28, smoothstep(k, 0, 0.7)),
      halfH * (lerp(0.2, 0.52, k) + Math.sin(time * 2) * 0.02),
      -depth);
    camera.localToWorld(m.position);
    this.lamp.position.copy(m.position).lerp(camera.position, 8 / depth).y += 5;
    m.rotation.set(time * 0.9, time * 0.6, time * 0.7);
    m.scale.setScalar(camera.aspect < 1 ? 2.2 : 3.2);
  }

  update(dt, { time, t, camera, touring, tourTime }) {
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
      const look = t > 0.02 ? 0.4 : -1.25 + Math.max(0, Math.sin(time * 0.7 + i * 2)) * 1.25;
      const head = cow.userData.head;
      head.rotation.z += (look - head.rotation.z) * Math.min(1, dt * 3);
    });

    // Recherche : elles tournent autour de la fusée, puis s'arrêtent pour la regarder partir
    const leaving = t > 0.02;
    if (!leaving) this.walk += dt;
    this.searchers.forEach((cow, i) => {
      const { angle, radius, dir } = cow.userData.search;
      const a = angle + dir * this.walk * 0.09;
      const step = leaving ? 0 : Math.abs(Math.sin(time * 5 + i * 1.7)) * 0.12;
      cow.position.set(Math.cos(a) * radius, PAD_TOP + step, Math.sin(a) * radius);
      cow.rotation.y = -a - dir * Math.PI / 2;
      // Le nez au sol, avec de temps en temps un coup d'œil à la ronde
      const peek = smoothstep(Math.sin(time * 1.1 + i * 1.9), 0.4, 0.8);
      const head = cow.userData.head;
      head.rotation.z += ((leaving ? 0.55 : lerp(-1.1, 0.15, peek)) - head.rotation.z) * Math.min(1, dt * 3);
      head.rotation.y = leaving ? 0 : Math.sin(time * 2.2 + i) * 0.45 * peek;
    });

    this.floatMarguerite(t, time, camera);

    let line = "";
    if (touring) {
      if (tourTime < 3.6) line = tr("🔔 Sées sonne les cloches. Personne n'a prévenu les pigeons.", "🔔 The bells of Sées are ringing. Nobody warned the pigeons.");
      else if (tourTime < 7.4) line = tr("🐄 Les vaches cherchent Marguerite. Personne ne l'a vue depuis la traite.", "🐄 The cows are looking for Marguerite. Nobody has seen her since milking.");
      else line = tr("👨‍🌾 « Elle est pas là-haut, des fois ? » « P'têt ben qu'oui, p'têt ben qu'non. »", "👨‍🌾 “Could she be up there?” “Maybe yes, maybe no.” (Very Norman.)");
    } else if (t > 0.13 && t < 0.46) {
      line = tr("🐄 MEUUUH ! (Traduction : « Si tu la vois, préviens-nous. »)", "🐄 MOOOO! (Translation: “If you see her, let us know.”)");
    } else if (t >= 0.61 && t < 0.9) {
      line = tr("🛰️ Là, qui flotte : Marguerite ! Retrouve-la avec le bouton 🐄.", "🛰️ Floating over there: Marguerite! Track her down with the 🐄 button.");
    }
    this.say(line);
  }
}
