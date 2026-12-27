import * as THREE from "three";
import { t as tr, LOCALE } from "./i18n.js";
import { loadGen, upgrade } from "./TextureLibrary.js";
import { LaunchFun, TOUR_SECONDS } from "./LaunchFun.js";

/**
 * Séquence cinématique de décollage vertical depuis la Normandie !
 * - Paysage normand procédural (collines vertes du bocage, champs en damier, haies,
 *   côte de la Manche & falaises blanches façon Étretat, pas de tir moderne & tour ombilicale)
 * - Dôme atmosphérique GLSL qui passe du ciel bleu normand au crépuscule stratosphérique puis aux étoiles
 * - Vraies couches de nuages 3D volumétriques traversées en pleine accélération
 * - Fumée / vapeur au décollage + tremblements caméra + transition fluide vers le Système Solaire
 */
// Repères (en secondes) relevés sur les enregistrements audio/launch-*.mp3
const VOICE = tr(
  { src: "audio/launch-fr.mp3", counts: [3.71, 5.06, 6.25, 7.42, 8.69], ignition: 8.75, liftoff: 9.64, word: null },
  { src: "audio/launch-en.mp3", counts: [3.35, 4.57, 5.76, 6.95, 8.19], ignition: 9.46, liftoff: 10.9, word: "IGNITION" }
);

export class LaunchSequence {
  constructor(renderer, ship, onComplete, audio = null) {
    this.renderer = renderer;
    this.ship = ship;
    this.onComplete = onComplete;
    this.audio = audio;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.2, 12000);
    this.isActive = false;
    this.elapsed = 0;
    this.duration = 11.5; // secondes

    // Un clone visuel du vaisseau est utilisé dans la scène normande isolée
    this.launchShip = null;
    this.skyMat = null;
    this.starsPoints = null;
    this.smokeParticles = [];
    this.cloudGroups = [];
    this.earthCurvature = null;
    this.launchPlumes = [];
    this.launchRings = [];
    this.launchExhaust = null;
    this.launchExhaustLight = null;

    // Éléments HUD
    this.hudEl = document.getElementById("launch-hud");
    this.altEl = document.getElementById("launch-alt");
    this.speedEl = document.getElementById("launch-speed");
    this.phaseEl = document.getElementById("launch-phase");
    this.progressEl = document.getElementById("launch-progress-bar");
    this.fadeEl = document.getElementById("launch-fade");
    this.skipBtn = document.getElementById("btn-skip-launch");

    if (this.skipBtn) {
      this.skipBtn.addEventListener("click", () => this.finish());
    }

    this.waiting = false; // écran d'accueil : avec ou sans le son
    this.holding = false; // compte à rebours : la fusée reste sur son pas de tir
    this.voice = null;
    this.choiceEl = document.getElementById("launch-choice");
    this.countEl = document.getElementById("launch-count");
    document.getElementById("btn-launch-voice")?.addEventListener("click", () => this.begin(true));
    document.getElementById("btn-launch-mute")?.addEventListener("click", () => this.begin(false));

    this._buildSky();
    this._buildNormandyTerrain();
    this._buildLaunchPad();
    this._buildSeesCathedral();
    this._buildClouds();
    this._buildSmoke();
    this._buildCurvedEarthHorizon();
    this._buildStars();
    this.fun = new LaunchFun(this.scene, (x, z) => this._terrainHeight(x, z), { x: -160, z: -30 });
    this.touring = false;
    this.tourTime = 0;
    this.clock = 0;
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(6500, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uProgress: { value: 0.0 }, // 0 = sol Normandie, 1 = espace noir
        uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uProgress;
        uniform vec3 uSunDir;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.25, 1.0);
          float p = uProgress;
          float sunDot = max(dot(d, uSunDir), 0.0);

          // 1. Matin normand : diffusion Rayleigh douce
          vec3 dayHorizon = vec3(0.80, 0.90, 0.98);
          vec3 dayMid     = vec3(0.32, 0.62, 0.94);
          vec3 dayZenith  = vec3(0.09, 0.30, 0.70);
          vec3 dayCol = mix(dayHorizon, dayMid, smoothstep(0.0, 0.32, h));
          dayCol = mix(dayCol, dayZenith, smoothstep(0.28, 0.95, h));

          // 2. Stratosphère : le noir descend du zénith, l'horizon garde sa lueur cyan
          vec3 stratoCol = mix(vec3(0.36, 0.70, 0.98), vec3(0.012, 0.038, 0.15), smoothstep(-0.12, 0.42, h));
          stratoCol += vec3(0.82, 0.38, 0.15) * pow(sunDot, 6.0) * exp(-abs(h) * 5.0) * 0.42;

          // 3. Espace : noir profond + fin limbe bleu le long de l'horizon courbe
          vec3 spaceCol = vec3(0.004, 0.008, 0.022);
          float limb = exp(-abs(h + 0.12) * 18.0);
          float limbWide = exp(-abs(h + 0.12) * 5.5) * 0.22;
          spaceCol += vec3(0.18, 0.55, 0.98) * (limb * 0.85 + limbWide);
          spaceCol += vec3(0.65, 0.85, 1.0) * pow(sunDot, 40.0) * 0.55;

          float zenithFade = smoothstep(0.16, 0.72, p + h * 0.32);
          float horizonFade = smoothstep(0.54, 0.96, p);
          vec3 col = mix(dayCol, stratoCol, zenithFade);
          col = mix(col, spaceCol, horizonFade);

          // Halo solaire : diffus dans l'air, net et brillant dans le vide
          col += vec3(1.0, 0.90, 0.70) * pow(sunDot, 14.0) * (0.55 - p * 0.25);
          col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9975, 0.9996, sunDot) * (1.2 + p * 1.5);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(geo, this.skyMat));

    // Lumières solaires & ciel de Normandie
    this.sunLight = new THREE.DirectionalLight(0xfff4dd, 2.6);
    this.sunLight.position.set(160, 220, -180);
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(0x9ec9ff, 0x3f6b36, 1.15);
    this.scene.add(this.hemiLight);
  }

  _createNormandyTexture() {
    const size = 1024;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    // Prairies vert émeraude normandes
    ctx.fillStyle = "#3f6e2f";
    ctx.fillRect(0, 0, size, size);

    // Champs en bocage (verts, colza jaune pâle, blé doré doux)
    const palette = [
      "#477a33", "#366229", "#558639", "#698f3f", "#8a9a48", "#3e6e35", "#2f5724",
    ];
    for (let i = 0; i < 240; i++) {
      ctx.save();
      ctx.translate(Math.random() * size, Math.random() * size);
      ctx.rotate((Math.random() - 0.5) * 0.8);
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      const w = 36 + Math.random() * 92;
      const h = 28 + Math.random() * 76;
      ctx.fillRect(-w / 2, -h / 2, w, h);

      // Haies de bocage sombre bordant les parcelles
      ctx.strokeStyle = "rgba(24, 52, 20, 0.72)";
      ctx.lineWidth = 3.5;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }

    // Manche (bande maritime bleu profond côté nord du terrain)
    const seaGrad = ctx.createLinearGradient(0, 0, 0, 290);
    seaGrad.addColorStop(0, "#124e78");
    seaGrad.addColorStop(0.75, "#1b6ca8");
    seaGrad.addColorStop(0.95, "#4fb0c6");
    seaGrad.addColorStop(1, "rgba(235, 240, 232, 0.85)");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, size, 270);

    // Falaises de craie blanche (façon Étretat)
    ctx.fillStyle = "#e8e6dc";
    ctx.fillRect(0, 265, size, 18);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  /** Grain d'herbe près de la caméra (le terrain seul serait flou au ras du sol). */
  _addGroundDetail(mat, grass) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrass = { value: grass };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uGrass;\nvarying vec3 vGround;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          float near = (1.0 - smoothstep(120.0, 450.0, length(vViewPosition))) * smoothstep(-760.0, -700.0, vGround.z);
          vec3 detail = texture2D(uGrass, vGround.xz / 22.0).rgb;
          vec3 mean = textureLod(uGrass, vec2(0.5), 12.0).rgb;
          diffuseColor.rgb *= mix(vec3(1.0), detail / max(mean, vec3(0.01)), near * 0.85);`
        );
    };
  }

  _terrainHeight(x, z) {
    const dist = Math.hypot(x, z);
    const flatMask = THREE.MathUtils.smoothstep(dist, 55, 220);
    let y =
      (Math.sin(x * 0.008) * Math.cos(z * 0.007) * 26 +
        Math.sin(x * 0.02 + z * 0.015) * 9) *
      flatMask;
    if (z < -760) {
      const drop = THREE.MathUtils.smoothstep(-z, 760, 900);
      y = THREE.MathUtils.lerp(y, -38, drop);
    }
    return y;
  }

  _buildNormandyTerrain() {
    const geo = new THREE.PlaneGeometry(3600, 3600, 96, 96);
    geo.rotateX(-Math.PI / 2);

    // Doux relief vallonné normand (plat au centre pour le pas de tir)
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this._terrainHeight(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this._createNormandyTexture(),
      roughness: 0.94,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(geo, mat);
    this.scene.add(terrain);
    this.terrainMat = mat;
    Promise.all([loadGen("terrain"), loadGen("grass", { repeat: [1, 1] })]).then(([map, grass]) => {
      if (!map) return;
      mat.map = map;
      if (grass) this._addGroundDetail(mat, grass);
      mat.needsUpdate = true;
    });

    // Arbres du bocage normand autour de la base
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.7, 3.5, 6);
    const crownGeo = new THREE.DodecahedronGeometry(3.2, 1);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x2c5a27, roughness: 0.95 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.95 });

    const treeGroup = new THREE.Group();
    for (let i = 0; i < 120; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 68 + Math.random() * 290;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (z < -680) continue;
      // Rien devant la cathédrale : la vue reste dégagée depuis le pas de tir
      const along = Math.max(0, Math.min(1, (x * -160 + z * -30) / (160 * 160 + 30 * 30)));
      if (Math.hypot(x + 160 * along, z + 30 * along) < 34 || Math.hypot(x + 160, z + 30) < 60) continue;

      const s = 0.75 + Math.random() * 1.1;
      const t = new THREE.Mesh(trunkGeo, trunkMat);
      t.position.set(x, 1.5 * s, z);
      t.scale.setScalar(s);
      treeGroup.add(t);

      const cr = new THREE.Mesh(crownGeo, treeMat);
      cr.position.set(x, 4.4 * s, z);
      cr.scale.set(s * 1.15, s * 0.9, s * 1.1);
      treeGroup.add(cr);
    }
    this.scene.add(treeGroup);
  }

  _buildLaunchPad() {
    const padGroup = new THREE.Group();

    // Grande plateforme béton circulaire + marquages aérospatiaux
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 42, 3.2, 48),
      new THREE.MeshStandardMaterial({ color: 0x4c545e, roughness: 0.85 })
    );
    pad.position.y = 1.1;
    padGroup.add(pad);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(18, 20.5, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xf5b041 })
    );
    ring.position.y = 2.75;
    padGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(9, 10, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x00d2ff })
    );
    innerRing.position.y = 2.76;
    padGroup.add(innerRing);

    // Tour de lancement / portique métallique élégant sur le côté
    const gantryMat = new THREE.MeshStandardMaterial({
      color: 0x6c7a89,
      metalness: 0.65,
      roughness: 0.4,
    });
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 34, 4.2),
      gantryMat
    );
    tower.position.set(-22, 18, 0);
    padGroup.add(tower);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(16, 1.4, 1.8),
      gantryMat
    );
    arm.position.set(-13, 21, 0);
    padGroup.add(arm);

    // Balise rouge aviation au sommet de la tour
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff3b5c })
    );
    beacon.position.set(-22, 35.8, 0);
    padGroup.add(beacon);

    // Projecteurs du pas de tir
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xfff3c4 })
      );
      lamp.position.set(Math.cos(a) * 32, 3.6, Math.sin(a) * 32);
      padGroup.add(lamp);
    });

    // Petite route d'accès vers la campagne normande
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 520).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.95 })
    );
    road.position.set(0, 0.35, 290);
    padGroup.add(road);

    this.scene.add(padGroup);
  }

  _buildSeesCathedral() {
    const cx = -160;
    const cz = -30;
    const baseY = this._terrainHeight(cx, cz) - 5;

    const cathedral = new THREE.Group();
    cathedral.position.set(cx, baseY, cz);
    cathedral.scale.setScalar(1.45);
    const dir = new THREE.Vector3(-cx, 0, -cz).normalize();
    cathedral.rotation.y = Math.atan2(-dir.x, -dir.z);

    const stone = new THREE.MeshStandardMaterial({
      color: 0xe8dfc9, roughness: 0.82, metalness: 0.02,
      emissive: 0x3a3020, emissiveIntensity: 0.45,
    });
    const stoneDark = new THREE.MeshStandardMaterial({
      color: 0xc4b79d, roughness: 0.88,
      emissive: 0x2a2216, emissiveIntensity: 0.4,
    });
    const slate = new THREE.MeshStandardMaterial({ color: 0x3a4450, roughness: 0.78 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x163a5c, roughness: 0.25, metalness: 0.1,
      emissive: 0x0a2238, emissiveIntensity: 0.6,
    });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.75, roughness: 0.35 });
    const shadow = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 1 });

    const box = (w, h, d, mat, x, y, z, group = cathedral) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    };

    // Parvis & socle profond (épouse le relief du bocage)
    box(36, 10, 82, stoneDark, 0, 1, 1);
    box(30, 0.5, 76, stone, 0, 6.1, 1);

    // Nef (croix latine) + toiture à deux versants
    box(13, 15, 42, stone, 0, 10, 4);
    [-1, 1].forEach((s) => {
      const roof = box(8.6, 0.5, 43, slate, s * 3.2, 19.3, 4);
      roof.rotation.z = s * -0.72;
    });

    // Transept avec rosaces nord & sud
    box(30, 14, 10, stone, 0, 9.5, 2);
    [-1, 1].forEach((s) => {
      const roof = box(10.5, 0.5, 16, slate, s * 7.5, 18.2, 2);
      roof.rotation.x = s * 0.68;
      const rose = new THREE.Mesh(new THREE.CircleGeometry(3.1, 24), glass);
      rose.position.set(s * 15.1, 11.5, 2);
      rose.rotation.y = s * Math.PI / 2;
      cathedral.add(rose);
      const roseRing = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.28, 8, 24), stoneDark);
      roseRing.position.copy(rose.position);
      roseRing.rotation.y = rose.rotation.y;
      cathedral.add(roseRing);
    });

    // Chœur & abside à cinq pans
    box(11.5, 14, 11, stone, 0, 9.5, 28);
    const apse = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 13.5, 5), stone);
    apse.position.set(0, 9.2, 35.5);
    cathedral.add(apse);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 7.5, 5), slate);
    apseRoof.position.set(0, 19.6, 35.5);
    cathedral.add(apseRoof);

    // Façade occidentale : ce qui fait reconnaître Sées, ce sont le porche profond
    // à trois arches, les gros contreforts et deux flèches très effilées.
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      cathedral.add(m);
      return m;
    };
    // Arc brisé (ogive) : largeur w, piédroits de hauteur h
    const ogive = (w, h, path = new THREE.Shape()) => {
      path.moveTo(-w / 2, 0);
      path.lineTo(-w / 2, h);
      path.quadraticCurveTo(-w / 2, h + w * 0.62, 0, h + w * 0.95);
      path.quadraticCurveTo(w / 2, h + w * 0.62, w / 2, h);
      path.lineTo(w / 2, 0);
      return path;
    };
    const extrude = (shape, depth) =>
      new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
    const lancet = (w, h, x, y, z) => add(new THREE.ShapeGeometry(ogive(w, h), 10), glass, x, y, z).rotateY(Math.PI);
    const triangle = (w, h) => {
      const t = new THREE.Shape();
      t.moveTo(-w / 2, 0);
      t.lineTo(0, h);
      t.lineTo(w / 2, 0);
      return t;
    };
    const pinnacle = (x, y, z, h = 5, r = 0.8) => {
      box(r * 1.3, h * 0.55, r * 1.3, stoneDark, x, y + h * 0.27, z);
      const tip = add(new THREE.ConeGeometry(r, h, 4), stone, x, y + h * 0.55 + h / 2, z);
      tip.rotation.y = Math.PI / 4;
    };

    // Massif central : mur, galerie d'arcatures, rose et grand pignon
    box(8, 22, 3.6, stone, 0, 14, -18.6);
    [-2.7, -0.9, 0.9, 2.7].forEach((x) => lancet(1.1, 2.6, x, 16, -20.45));
    box(8.4, 0.6, 4.4, stoneDark, 0, 15.6, -18.8);
    box(8.4, 0.6, 4.4, stoneDark, 0, 20.4, -18.8);
    add(new THREE.CircleGeometry(2.4, 24), glass, 0, 23, -20.46).rotation.y = Math.PI;
    add(new THREE.TorusGeometry(2.4, 0.35, 8, 24), stoneDark, 0, 23, -20.5);
    add(extrude(triangle(10, 9.5), 1.4), stone, 0, 25.6, -20);
    box(0.35, 2.6, 0.35, gold, 0, 36.2, -19.3);
    box(1.5, 0.35, 0.35, gold, 0, 36.5, -19.3);

    // Porche : trois grandes arches en saillie, chacune sous son gâble pointu
    [{ x: 0, w: 6.4, h: 8.5, d: 6 }, { x: -7.3, w: 4.6, h: 7, d: 5 }, { x: 7.3, w: 4.6, h: 7, d: 5 }].forEach((p) => {
      const outer = ogive(p.w + 1.8, p.h + 0.4);
      outer.holes.push(ogive(p.w, p.h, new THREE.Path()));
      add(extrude(outer, p.d), stone, p.x, 3, -20.4 - p.d);
      // Voussures en retrait
      [0.72, 0.5].forEach((k, i) => {
        const ring = ogive(p.w, p.h);
        ring.holes.push(ogive(p.w * k, p.h * (0.93 - i * 0.07), new THREE.Path()));
        add(extrude(ring, 0.5), stoneDark, p.x, 3, -23 + i * 1.3);
      });
      add(new THREE.ShapeGeometry(ogive(p.w, p.h), 10), shadow, p.x, 3, -20.5).rotateY(Math.PI);
      add(extrude(triangle(p.w + 2.2, p.w * 0.95), 0.9), stoneDark, p.x, 3 + p.h + p.w * 0.75, -20.4 - p.d - 0.05);
      pinnacle(p.x, 3 + p.h + p.w * 1.65, -20.4 - p.d + 0.4, 2.2, 0.4);
    });
    // Les deux gros contreforts à ressauts qui encadrent le portail central
    [-4.3, 4.3].forEach((x) => {
      box(1.8, 14, 8, stoneDark, x, 10, -24);
      box(1.6, 9, 5.5, stone, x, 21.5, -22.8);
      box(1.4, 5, 3.6, stoneDark, x, 28.5, -21.9);
      pinnacle(x, 31, -21.9, 5.5, 0.9);
      pinnacle(x, 17, -26.8, 4, 0.7);
    });

    // Deux tours : base carrée, étage octogonal, flèche de pierre de 70 m
    [-8, 8].forEach((tx) => {
      const out = Math.sign(tx);
      box(7.2, 25, 7.2, stone, tx, 15.5, -18.6);
      [-1, 1].forEach((ax) => [-1, 1].forEach((az) => {
        box(1.3, 26, 1.3, stoneDark, tx + ax * 3.6, 15.5, -18.6 + az * 3.6);
      }));
      [15.6, 27.8].forEach((by) => box(8.4, 0.7, 8.4, stoneDark, tx, by, -18.6));
      [-1.6, 1.6].forEach((dx) => {
        lancet(1.5, 7, tx + dx, 17.5, -22.3);
        box(0.35, 8, 1.5, glass, tx + out * 3.65, 21.5, -18.6 + dx);
      });
      // Étage octogonal, avec ses quatre clochetons d'angle
      add(new THREE.CylinderGeometry(3.5, 3.6, 9, 8), stone, tx, 32.6, -18.6).rotation.y = Math.PI / 8;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const bay = lancet(1.2, 4.6, tx + Math.sin(a) * 3.42, 29.4, -18.6 - Math.cos(a) * 3.42);
        bay.rotation.y = Math.PI - a;
      }
      [-1, 1].forEach((ax) => [-1, 1].forEach((az) => pinnacle(tx + ax * 3.1, 28.2, -18.6 + az * 3.1, 8.5, 0.95)));
      box(7.4, 0.6, 7.4, stoneDark, tx, 37.3, -18.6).rotation.y = Math.PI / 8;
      // Flèche effilée, ajourée de petites ouvertures
      add(new THREE.ConeGeometry(3.4, 24, 8), stone, tx, 49.3, -18.6).rotation.y = Math.PI / 8;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        [[40.5, 2.2], [45.5, 1.7], [50.5, 1.2]].forEach(([y, h]) => {
          const r = 3.4 * (1 - (y + h / 2 - 37.3) / 24) * Math.cos(Math.PI / 8) + 0.12;
          const slit = box(h * 0.22, h, 0.15, shadow, tx + Math.sin(a) * r, y, -18.6 - Math.cos(a) * r);
          slit.rotation.order = "YXZ";
          slit.rotation.set(Math.atan(3.14 / 24), -a, 0);
        });
      }
      box(0.3, 3, 0.3, gold, tx, 62.6, -18.6);
      box(1.4, 0.3, 0.3, gold, tx, 63, -18.6);
    });

    // Arcs-boutants puissants le long de la nef (6 travées de chaque côté)
    for (let i = 0; i < 6; i++) {
      const bz = -14 + i * 6.8;
      [-1, 1].forEach((s) => {
        box(2.0, 10.5, 2.0, stoneDark, s * 10.8, 7.8, bz);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.8, 4), stone);
        pin.rotation.y = Math.PI / 4;
        pin.position.set(s * 10.8, 14.9, bz);
        cathedral.add(pin);
        const upper = box(6.5, 0.75, 1.15, stone, s * 8.6, 12.9, bz);
        upper.rotation.z = s * -0.78;
        const lower = box(5.8, 0.65, 1.0, stoneDark, s * 8.8, 9.4, bz);
        lower.rotation.z = s * -0.48;
        box(0.45, 4.4, 1.6, glass, s * 6.7, 12.6, bz + 3.2);
      });
    }

    this._applyStone(cathedral, [stone, stoneDark]);
    this.scene.add(cathedral);

    // Petit bourg normand à colombages autour de la cathédrale
    const village = new THREE.Group();
    const plaster = new THREE.MeshStandardMaterial({ color: 0xe8e0cf, roughness: 0.9 });
    const timber = new THREE.MeshStandardMaterial({ color: 0x4c3824, roughness: 0.9 });
    const houseRoof = new THREE.MeshStandardMaterial({ color: 0x3f4a56, roughness: 0.85 });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + Math.random() * 0.2;
      const r = 44 + Math.random() * 48;
      const hx = cx + Math.cos(a) * r;
      const hz = cz + Math.sin(a) * r;
      const hy = this._terrainHeight(hx, hz) - 1.5;
      const w = 5 + Math.random() * 4;
      const h = 4 + Math.random() * 3;
      const d = 6 + Math.random() * 4;
      const house = new THREE.Group();
      house.position.set(hx, hy, hz);
      house.rotation.y = Math.random() * Math.PI * 2;
      box(w, h, d, plaster, 0, h / 2, 0, house);
      box(w + 0.2, 0.28, 0.25, timber, 0, h * 0.52, d / 2 + 0.08, house);
      box(0.25, h, 0.25, timber, -w / 2, h / 2, d / 2 + 0.08, house);
      box(0.25, h, 0.25, timber, w / 2, h / 2, d / 2 + 0.08, house);
      const roofL = box(w * 0.72, 0.3, d + 0.6, houseRoof, -w * 0.26, h + 1.4, 0, house);
      roofL.rotation.z = 0.68;
      const roofR = box(w * 0.72, 0.3, d + 0.6, houseRoof, w * 0.26, h + 1.4, 0, house);
      roofR.rotation.z = -0.68;
      village.add(house);
    }
    this.scene.add(village);
  }

  _applyStone(cathedral, materials) {
    cathedral.traverse((mesh) => {
      if (!mesh.isMesh || !materials.includes(mesh.material)) return;
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      geo.computeVertexNormals();
      const pos = geo.attributes.position;
      const nor = geo.attributes.normal;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + mesh.position.x;
        const y = pos.getY(i) + mesh.position.y;
        const z = pos.getZ(i) + mesh.position.z;
        const nx = Math.abs(nor.getX(i));
        const ny = Math.abs(nor.getY(i));
        const nz = Math.abs(nor.getZ(i));
        const u = ny > nx && ny > nz ? x : nx > nz ? z : x;
        const v = ny > nx && ny > nz ? z : y;
        uv.set([u / 14, v / 14], i * 2);
      }
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      mesh.geometry = geo;
    });
    materials.forEach((m) => {
      upgrade(m, "map", "stone", { repeat: [1, 1] });
      upgrade(m, "bumpMap", "stone-bump", { repeat: [1, 1], color: false }, () => (m.bumpScale = 0.6));
    });
  }

  _createCloudSpriteTexture() {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    const puffs = [
      [128, 128, 92, 0.65],
      [88, 134, 68, 0.52],
      [168, 132, 72, 0.52],
      [122, 98, 66, 0.48],
      [152, 104, 54, 0.42],
    ];
    puffs.forEach(([x, y, r, a]) => {
      const g = ctx.createRadialGradient(x, y - 10, 6, x, y, r);
      g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
      g.addColorStop(0.55, `rgba(232, 240, 252, ${a * 0.65})`);
      g.addColorStop(1, "rgba(210, 224, 245, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildClouds() {
    const cloudTex = this._createCloudSpriteTexture();
    // Plusieurs couches de nuages normands traversées pendant l'ascension !
    const layers = [
      { yMin: 180, yMax: 290, count: 44, spread: 420, sizeMin: 110, sizeMax: 220 },
      { yMin: 420, yMax: 620, count: 56, spread: 560, sizeMin: 140, sizeMax: 280 },
      { yMin: 780, yMax: 980, count: 28, spread: 640, sizeMin: 160, sizeMax: 300 },
    ];

    layers.forEach((layer) => {
      const g = new THREE.Group();
      for (let i = 0; i < layer.count; i++) {
        const baseOpacity = 0.72 + Math.random() * 0.24;
        const mat = new THREE.SpriteMaterial({
          map: cloudTex,
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
        });
        const s = new THREE.Sprite(mat);
        s.userData.baseOpacity = baseOpacity;
        const scale = layer.sizeMin + Math.random() * (layer.sizeMax - layer.sizeMin);
        s.scale.set(scale * 1.45, scale * 0.72, 1);

        // Laisse un léger couloir près du centre mais fait passer les nuages très près des ailes
        const ang = Math.random() * Math.PI * 2;
        const r = 18 + Math.random() * layer.spread;
        s.position.set(
          Math.cos(ang) * r,
          layer.yMin + Math.random() * (layer.yMax - layer.yMin),
          Math.sin(ang) * r
        );
        g.add(s);
      }
      this.scene.add(g);
      this.cloudGroups.push(g);
      g.children.forEach((s, i) => {
        upgrade(s.material, "map", `cloud-${1 + (i % 4)}`, {}, () => {
          const w = s.scale.x;
          s.scale.set(w, w * 0.8, 1);
          s.material.rotation = (Math.random() - 0.5) * 0.25;
        });
      });
    });
  }

  _buildSmoke() {
    const tex = this._createCloudSpriteTexture();
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: 0xf4eee6,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      this.scene.add(s);
      upgrade(mat, "map", "cloud-4");
      this.smokeParticles.push({
        sprite: s,
        vel: new THREE.Vector3(),
        age: 1,
        life: 1.5,
      });
    }
    this.smokeTimer = 0;
  }

  _createEarthHorizonTexture() {
    const w = 1024;
    const h = 512;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");

    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, "#081f42");
    ocean.addColorStop(0.45, "#0e4d8c");
    ocean.addColorStop(0.8, "#1b7ec0");
    ocean.addColorStop(1, "#6fc2e8");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    // Terres & îles estompées
    for (let i = 0; i < 24; i++) {
      const x = Math.random() * w;
      const y = 120 + Math.random() * 320;
      const r = 28 + Math.random() * 90;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, "rgba(72, 112, 74, 0.55)");
      g.addColorStop(0.6, "rgba(122, 128, 88, 0.35)");
      g.addColorStop(1, "rgba(122, 128, 88, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.5, r * 0.7, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bancs de nuages blancs tourbillonnants
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 18 + Math.random() * 70;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${0.18 + Math.random() * 0.35})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 2.1, r * 0.55, (Math.random() - 0.5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildCurvedEarthHorizon() {
    // Courbure de la Terre avec océans, nuages et limbe atmosphérique lumineux
    const geo = new THREE.SphereGeometry(2600, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.42);
    const mat = new THREE.MeshBasicMaterial({
      map: this._createEarthHorizonTexture(),
      transparent: true,
      opacity: 0,
    });
    this.earthCurvature = new THREE.Mesh(geo, mat);
    this.earthCurvature.position.set(0, -2520, 0);
    this.scene.add(this.earthCurvature);
    upgrade(mat, "map", "orbit-view", {}, () => {
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      const span = 2 * 2600 * Math.sin(Math.PI * 0.42);
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, pos.getX(i) / span + 0.5, 0.5 - pos.getZ(i) / span);
      }
      uv.needsUpdate = true;
    });

    const atmoGeo = new THREE.SphereGeometry(2675, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.42);
    this.earthAtmoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: `
        varying vec3 vNormalV;
        varying vec3 vView;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vNormalV;
        varying vec3 vView;
        void main() {
          float rim = pow(1.0 - max(dot(vNormalV, vView), 0.0), 2.6);
          gl_FragColor = vec4(vec3(0.25, 0.62, 1.0) * rim * 1.4, rim * uOpacity);
        }
      `,
    });
    this.earthAtmo = new THREE.Mesh(atmoGeo, this.earthAtmoMat);
    this.earthAtmo.position.copy(this.earthCurvature.position);
    this.scene.add(this.earthAtmo);
  }

  _buildStars() {
    const makeLayer = (count, size, colored) => {
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const r = 4200 + Math.random() * 1400;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) - 400;
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
        const tint = Math.random();
        col[i * 3] = colored ? (tint > 0.82 ? 1.0 : 0.82 + tint * 0.18) : 1;
        col[i * 3 + 1] = colored ? (tint > 0.82 ? 0.86 : 0.9 + tint * 0.1) : 1;
        col[i * 3 + 2] = colored ? (tint > 0.82 ? 0.68 : 1.0) : 1;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      if (colored) geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return new THREE.Points(
        geo,
        new THREE.PointsMaterial({
          size,
          color: colored ? 0xffffff : 0xdceaff,
          vertexColors: colored,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
    };
    this.starsPoints = makeLayer(3200, 8, false);
    this.brightStars = makeLayer(420, 17, true);
    this.scene.add(this.starsPoints);
    this.scene.add(this.brightStars);
  }

  _buildLaunchExhaust() {
    const group = new THREE.Group();
    group.position.set(0, 0, 6.1);

    const layers = [
      { radius: 2.1, length: 15, color: 0xff5a00, opacity: 0.42 },
      { radius: 1.45, length: 12, color: 0xffa92b, opacity: 0.62 },
      { radius: 0.85, length: 9, color: 0xfff3c4, opacity: 0.9 },
    ];
    this.exhaustLayers = layers.map((cfg) => {
      const geo = new THREE.ConeGeometry(cfg.radius, cfg.length, 24, 1, true);
      geo.rotateX(Math.PI / 2);
      geo.translate(0, 0, cfg.length / 2);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: cfg.color,
          transparent: true,
          opacity: cfg.opacity,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      group.add(mesh);
      return mesh;
    });

    const flare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this._createCloudSpriteTexture(),
        color: 0xffcf70,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flare.position.set(0, 0, 1.2);
    flare.scale.set(9, 9, 1);
    group.add(flare);
    this.exhaustFlare = flare;

    this.launchExhaust = group;
    this.launchShip.add(group);

    this.launchExhaustLight = new THREE.PointLight(0xff9b35, 6, 120, 1.4);
    this.launchExhaustLight.position.set(0, 0, 8);
    this.launchShip.add(this.launchExhaustLight);
  }

  _collectLaunchThrusters() {
    this.launchPlumes = [];
    this.launchRings = [];
    this.launchHalos = [];
    this.launchEngineHalos = [];
    this.launchShip.traverse((obj) => {
      if (obj.userData && obj.userData.plumePart) {
        this.launchPlumes.push(obj);
      } else if (obj.userData && obj.userData.turbineRing) {
        this.launchRings.push(obj);
      } else if (obj.userData && obj.userData.strobeHalo) {
        this.launchHalos.push(obj);
      } else if (obj.userData && obj.userData.engineHalo) {
        this.launchEngineHalos.push(obj);
      }
    });
  }

  _animateLaunchThrusters(level, fiery, clock) {
    const flicker = 0.86 + Math.sin(clock * 58) * 0.14;
    this.launchPlumes.forEach((part) => {
      const kind = part.userData.plumePart;
      const base = part.userData.baseScale || 1;
      const len = base * level * flicker;
      if (kind === "outer") {
        part.scale.set(base * (fiery ? 1.5 : 0.96), base * (fiery ? 1.5 : 0.96), Math.max(0.14, len * (fiery ? 1.35 : 1)));
        part.material.color.setHex(fiery ? 0xff7b00 : 0x00c8ff);
        part.material.opacity = Math.min(0.95, 0.3 + level * 0.4);
      } else if (kind === "mid") {
        part.scale.set(base * (fiery ? 1.28 : 0.9), base * (fiery ? 1.28 : 0.9), Math.max(0.12, len * (fiery ? 1.3 : 0.95)));
        part.material.color.setHex(fiery ? 0xffd166 : 0x67e8f9);
      } else {
        part.scale.set(base * (fiery ? 1.15 : 0.85), base * (fiery ? 1.15 : 0.85), Math.max(0.1, len * (fiery ? 1.25 : 0.86)));
      }
    });
    this.launchRings.forEach((ring) => {
      ring.material.color.setHex(fiery ? 0xffbe3b : 0x00f0ff);
    });
    this.launchHalos.forEach((halo) => {
      const on = Math.sin(clock * 7.5) > 0.72;
      halo.material.opacity = on ? 0.85 : 0.12;
      halo.scale.setScalar(on ? 1.7 : 0.8);
    });
    this.launchEngineHalos.forEach((halo) => {
      const base = halo.userData.baseScale || 1;
      halo.material.color.setHex(fiery ? 0xffa62b : 0x00e5ff);
      halo.material.opacity = Math.min(1, 0.35 + level * 0.35);
      halo.scale.setScalar(base * (2.4 + level * (fiery ? 2.2 : 1.4)) * flicker);
    });
    if (this.launchExhaust) {
      const s = fiery ? 0.65 + level * 0.65 : 0.12;
      this.launchExhaust.scale.set(s, s, Math.max(0.15, level * (fiery ? 1.25 : 0.5)));
      this.exhaustLayers.forEach((layer) => {
        layer.visible = fiery;
      });
      if (this.exhaustFlare) this.exhaustFlare.visible = fiery;
    }
    if (this.launchExhaustLight) {
      this.launchExhaustLight.intensity = fiery ? 3 + level * 6 : 1.2;
      this.launchExhaustLight.color.setHex(fiery ? 0xff9b35 : 0x00e5ff);
    }
  }

  start() {
    this.isActive = true;
    this.elapsed = 0;
    if (this.audio) this.audio.startLaunch();

    // Clone du vaisseau pour la scène de décollage (évite de déplacer le vaisseau spatial principal)
    if (this.launchShip) {
      this.scene.remove(this.launchShip);
    }
    this.launchShip = this.ship.visualGroup.clone();
    // Dressé à la VERTICALE (+Y vers le ciel normand !)
    this.launchShip.rotation.set(Math.PI / 2, 0, 0);
    this.launchShip.position.set(0, 11.8, 0);
    this.scene.add(this.launchShip);
    this._collectLaunchThrusters();
    this._buildLaunchExhaust();

    // Flottement fumée reset
    this.smokeParticles.forEach((p) => {
      p.age = 1;
      p.sprite.material.opacity = 0;
    });

    if (this.hudEl) this.hudEl.classList.remove("hidden");
    if (this.fadeEl) {
      this.fadeEl.classList.add("hidden");
      this.fadeEl.style.opacity = "0";
    }

    const params = new URLSearchParams(window.location.search);
    this.touring = false;
    this.tourTime = 0;
    this.fun.reset();
    this.waiting = !!this.choiceEl && !params.has("skip") && !params.has("launch");
    this.choiceEl?.classList.toggle("hidden", !this.waiting);
    this.countEl?.classList.add("hidden");

    this.resize(window.innerWidth, window.innerHeight);
  }

  /** Départ choisi par le visiteur : le clic autorise le navigateur à jouer le son. */
  begin(withSound) {
    if (!this.isActive || !this.waiting) return;
    this.waiting = false;
    this.elapsed = 0;
    this.choiceEl?.classList.add("hidden");
    if (this.audio) {
      this.audio.setMuted(!withSound);
      this.audio.onUnlock?.();
    }
    // La voix sert aussi d'horloge au compte à rebours : sans le son, elle joue en sourdine.
    // Ce premier play(), déclenché par le clic, est indispensable sur iPhone.
    const voice = new Audio(VOICE.src);
    voice.muted = true;
    voice.play().then(() => {
      if (this.voice === voice && this.touring) {
        voice.pause();
        voice.currentTime = 0;
      }
    }).catch(() => {});
    this.voice = voice;
    this.holding = true;
    this.touring = true;
    this.tourTime = 0;
    this.audio?.playBells(TOUR_SECONDS - 1.5);
    this.audio?.moo(5.2);
  }

  _endTour() {
    this.touring = false;
    this.stalled = 0;
    this.audio?.stopBells();
    if (!this.voice) return this._releaseHold();
    this.voice.muted = !!this.audio?.muted;
    this.voice.currentTime = 0;
    this.voice.play().catch(() => this._releaseHold()); // voix illisible : on décolle quand même
  }

  _releaseHold() {
    this.holding = false;
    this.countEl?.classList.add("hidden");
  }

  _syncVoice() {
    if (!this.voice || this.touring) return;
    this.voice.muted = !!this.audio?.muted;
    const v = this.voice.currentTime;
    const ignitionEnd = 0.08 * this.duration;

    if (this.holding) {
      if (v >= VOICE.liftoff || this.voice.ended || this.voice.error) {
        this.holding = false;
        this.elapsed = ignitionEnd;
        this.audio?.moo(1.3);
      } else {
        this.elapsed = Math.max(0, (v - VOICE.ignition) / (VOICE.liftoff - VOICE.ignition)) * ignitionEnd;
      }
    }

    if (!this.countEl) return;
    const passed = VOICE.counts.filter((c) => v >= c).length;
    let label = passed ? String(6 - passed) : "";
    if (VOICE.word && v >= VOICE.ignition) label = VOICE.word;
    if (v >= VOICE.liftoff) label = tr("DÉCOLLAGE !", "LIFT-OFF!");
    if (v >= VOICE.liftoff + 1.6) label = "";
    this.countEl.textContent = label;
    this.countEl.classList.toggle("hidden", !label);
    this.countEl.classList.toggle("word", label.length > 1);
  }

  finish() {
    if (!this.isActive) return;
    this.isActive = false;
    this.waiting = false;
    this.holding = false;
    this.touring = false;
    this.fun.say("");
    this.audio?.stopBells();
    if (this.voice) {
      this.voice.pause();
      this.voice = null;
    }
    this.choiceEl?.classList.add("hidden");
    this.countEl?.classList.add("hidden");
    if (this.audio) this.audio.endLaunch();
    if (this.hudEl) this.hudEl.classList.add("hidden");
    if (this.fadeEl) {
      this.fadeEl.style.opacity = "0";
      setTimeout(() => {
        if (this.fadeEl && !this.isActive) this.fadeEl.classList.add("hidden");
      }, 750);
    }
    if (this.onComplete) this.onComplete();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 74 : 56; // écran vertical : champ plus large
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    if (!this.isActive) return false;
    this.elapsed += dt;
    // Debug : ?launch=0.3 fige la séquence à 30 %
    const freeze = parseFloat(new URLSearchParams(window.location.search).get("launch"));
    if (!Number.isNaN(freeze)) this.elapsed = freeze * this.duration;
    this.clock += dt;
    if (this.waiting) this.elapsed = 0;
    if (this.touring) {
      this.elapsed = 0;
      this.tourTime += dt;
      if (this.tourTime >= TOUR_SECONDS) this._endTour();
    } else if (this.holding && this.voice && this.voice.currentTime === 0) {
      // Réseau mobile capricieux : sans voix au bout de 4 s, on décolle
      this.stalled += dt;
      if (this.stalled > 4) this._releaseHold();
    }
    this._syncVoice();
    const t = Math.min(1, this.elapsed / this.duration);
    if (this.audio) {
      const a = Math.max(0, (t - 0.08) / 0.92);
      this.audio.update(t, Math.min(1, Math.pow(a, 1.35)));
    }

    // === COURBE D'ALTITUDE DU DÉCOLLAGE VERTICAL ===
    // 0.0 -> 0.12 : Allumage sur le pas de tir normand (vapeur + rugissement)
    // 0.12 -> 0.55 : Ascension verticale à travers le ciel bleu puis les nuages !
    // 0.55 -> 0.85 : Sortie des nuages → stratosphère indigo → étoiles visibles
    // 0.85 -> 1.00 : Bascule douce vers le Système Solaire
    let altY = 11.8;
    let speedNorm = 0;
    if (t > 0.08) {
      const a = (t - 0.08) / 0.92;
      altY = 11.8 + Math.pow(a, 2.35) * 1950;
      speedNorm = Math.min(1, Math.pow(a, 1.35));
    }

    if (this.launchShip) {
      this.launchShip.position.y = altY;
      // Légère rotation de roulis cinématique après la sortie des nuages
      const rollInSpace = THREE.MathUtils.smoothstep(t, 0.52, 0.92) * 0.65;
      this.launchShip.rotation.set(Math.PI / 2 - THREE.MathUtils.smoothstep(t, 0.72, 1.0) * 0.45, rollInSpace, 0);

      const fiery = t < 0.58;
      const flame = this.waiting || this.touring ? 0 : t < 0.08 ? 0.15 + (t / 0.08) * 0.75 + Math.sin(this.elapsed * 30) * 0.04 : 0.95 + speedNorm * 0.85;
      this._animateLaunchThrusters(flame, fiery, this.elapsed);
    }

    // Progression atmosphérique : le zénith s'assombrit en premier, puis l'horizon s'ouvre sur l'espace
    const skyProgress = THREE.MathUtils.smoothstep(t, 0.34, 0.94);
    if (this.skyMat) {
      this.skyMat.uniforms.uProgress.value = skyProgress;
    }

    const starFade = THREE.MathUtils.smoothstep(t, 0.54, 0.88);
    if (this.starsPoints) {
      this.starsPoints.material.opacity = starFade * (0.9 + Math.sin(this.elapsed * 2.3) * 0.08);
    }
    if (this.brightStars) {
      this.brightStars.material.opacity = starFade * (0.88 + Math.sin(this.elapsed * 3.7 + 1) * 0.1);
    }

    const cloudFade = 1 - THREE.MathUtils.smoothstep(t, 0.56, 0.76);
    this.cloudGroups.forEach((g) => {
      g.children.forEach((s) => {
        // Les nuages traversés s'estompent : le vaisseau reste lisible
        const clear = 0.15 + 0.85 * THREE.MathUtils.smoothstep(s.position.distanceTo(this.camera.position), 60, 280);
        s.material.opacity = (s.userData.baseOpacity || 0.8) * cloudFade * clear;
      });
    });

    const earthFade = THREE.MathUtils.smoothstep(t, 0.58, 0.84);
    if (this.earthCurvature) {
      this.earthCurvature.material.opacity = earthFade * 0.95;
      this.earthCurvature.position.y =
        altY - 2660 - THREE.MathUtils.smoothstep(t, 0.58, 1.0) * 380;
    }
    if (this.earthAtmo) {
      this.earthAtmo.position.y = this.earthCurvature.position.y;
    }
    if (this.earthAtmoMat) {
      this.earthAtmoMat.uniforms.uOpacity.value = earthFade * 0.95;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.18, skyProgress);
    }
    if (this.sunLight) {
      this.sunLight.intensity = THREE.MathUtils.lerp(2.6, 3.3, skyProgress);
    }

    // === FUMÉE / VAPEUR DE DÉCOLLAGE ===
    if (t < 0.26 && !this.waiting && !this.touring) {
      this.smokeTimer += dt;
      if (this.smokeTimer > 0.03) {
        this.smokeTimer = 0;
        const p = this.smokeParticles.find((sp) => sp.age >= 1);
        if (p) {
          p.age = 0;
          p.life = 1.2 + Math.random() * 0.9;
          const ang = Math.random() * Math.PI * 2;
          const speed = 34 + Math.random() * 40;
          p.sprite.position.set(
            (Math.random() - 0.5) * 4,
            3,
            (Math.random() - 0.5) * 4
          );
          p.vel.set(Math.cos(ang) * speed, Math.random() * 2.5, Math.sin(ang) * speed);
          p.sprite.scale.set(10, 7, 1);
          p.sprite.material.opacity = 0.5;
        }
      }
    }
    this.smokeParticles.forEach((p) => {
      if (p.age >= 1) return;
      p.age += dt / p.life;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.95);
      const s = 10 + p.age * 34;
      p.sprite.scale.set(s, s * 0.6, 1);
      p.sprite.material.opacity = (1 - p.age) * 0.5;
    });

    // === CAMÉRA CINÉMATIQUE ===
    const orbitAngle = THREE.MathUtils.lerp(0.65, 2.35, Math.pow(t, 1.1));
    const camDist = THREE.MathUtils.lerp(38, 48, Math.sin(t * Math.PI));
    const camHeightOffset =
      THREE.MathUtils.lerp(-7, -16, THREE.MathUtils.smoothstep(t, 0.08, 0.45)) +
      THREE.MathUtils.smoothstep(t, 0.62, 0.95) * 11;

    // Tremblement moteur au décollage et dans les nuages, puis calme absolu dans l'espace
    const shakeStrength =
      this.waiting || this.touring ? 0 : t < 0.08 ? 0.1 : t < 0.65 ? Math.max(0.08, 0.55 * (1 - Math.abs(t - 0.28) * 2)) * (1 - THREE.MathUtils.smoothstep(t, 0.56, 0.65)) : 0;
    const sx = (Math.random() - 0.5) * shakeStrength;
    const sy = (Math.random() - 0.5) * shakeStrength;

    this.camera.position.set(
      Math.cos(orbitAngle) * camDist + sx,
      Math.max(4.5, altY + camHeightOffset + sy),
      Math.sin(orbitAngle) * camDist
    );
    this.camera.lookAt(0, altY + 2 - THREE.MathUtils.smoothstep(t, 0.72, 1.0) * 5, 0);
    if (this.touring) {
      // Le tour se termine exactement sur le cadrage de départ du décollage
      this.fun.tourCamera(this.camera, this.tourTime, 0.65, 38, Math.max(4.5, altY - 7), altY + 2);
    }
    this.fun.update(dt, { time: this.clock, t, altY, camera: this.camera, touring: this.touring, tourTime: this.tourTime });

    // === HUD DE DÉCOLLAGE ===
    if (this.progressEl) {
      this.progressEl.style.width = `${Math.round(t * 100)}%`;
    }
    if (this.altEl && this.speedEl && this.phaseEl) {
      const altMeters = Math.round(Math.pow(Math.max(0, t - 0.08) / 0.92, 2.4) * 185000);
      if (altMeters < 1000) {
        this.altEl.textContent = `${altMeters} m`;
      } else {
        this.altEl.textContent = `${(altMeters / 1000).toFixed(1)} km`;
      }

      const mach = (speedNorm * 25.4).toFixed(1);
      if (speedNorm < 0.05) {
        this.speedEl.textContent = "0 km/h";
      } else if (parseFloat(mach) < 1.2) {
        this.speedEl.textContent = `${Math.round(speedNorm * 12400).toLocaleString(LOCALE)} km/h`;
      } else {
        this.speedEl.textContent = `Mach ${mach}`;
      }

      if (this.waiting) this.phaseEl.textContent = tr("PRÊT AU DÉCOLLAGE · CATHÉDRALE DE SÉES EN VUE", "READY FOR LIFT-OFF · SÉES CATHEDRAL IN SIGHT");
      else if (this.touring) this.phaseEl.textContent = tr("TOUR DU PROPRIÉTAIRE · SÉES, NORMANDIE", "A LOOK AROUND · SÉES, NORMANDY");
      else if (this.holding && t === 0) this.phaseEl.textContent = tr("COMPTE À REBOURS · BOCAGE NORMAND", "COUNTDOWN · NORMANDY COUNTRYSIDE");
      else if (t < 0.11) this.phaseEl.textContent = tr("ALLUMAGE MOTEURS · CATHÉDRALE DE SÉES EN VUE", "ENGINE IGNITION · SÉES CATHEDRAL IN SIGHT");
      else if (t < 0.34) this.phaseEl.textContent = tr("DÉCOLLAGE VERTICAL · BOCAGE NORMAND", "VERTICAL TAKE-OFF · NORMANDY COUNTRYSIDE");
      else if (t < 0.56) this.phaseEl.textContent = tr("TRAVERSÉE DES NUAGES", "THROUGH THE CLOUDS");
      else if (t < 0.80) this.phaseEl.textContent = tr("STRATOSPHÈRE · SORTIE ATMOSPHÉRIQUE", "STRATOSPHERE · LEAVING THE ATMOSPHERE");
      else this.phaseEl.textContent = tr("INSERTION ORBITALE · SYSTÈME SOLAIRE", "ORBITAL INSERTION · SOLAR SYSTEM");
    }

    // Voile lumineux de sortie d'atmosphère, puis fondu doux vers le Système Solaire
    if (this.fadeEl) {
      if (t > 0.88) {
        const f = THREE.MathUtils.smoothstep(t, 0.88, 1.0);
        this.fadeEl.classList.remove("hidden");
        this.fadeEl.style.opacity = String(f * 0.78);
      } else if (t < 0.85) {
        this.fadeEl.style.opacity = "0";
        this.fadeEl.classList.add("hidden");
      }
    }

    // Rendu direct de la scène de décollage
    this.renderer.render(this.scene, this.camera);

    if (t >= 1) {
      this.finish();
      return false;
    }
    return true;
  }
}
