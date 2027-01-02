import { animateAccretion } from "./AccretionFlow.js";
import * as THREE from "three";
import { t as tr } from "./i18n.js";
import { loadGen } from "./TextureLibrary.js";
import { rayonProfond, directionCeleste, enUnites, UA, chezEtoile } from "./Echelle.js";
import { buildDustDisc } from "./DustDisc.js";
import { createDot } from "./Point.js";
import { buildStarSurface, buildPulsar, buildMagnetar, buildAccretion, buildGasStream } from "./Star.js";
import { createDidymos } from "./Didymos.js";
import { galaxyVolume, nebulaVolume } from "./Volume.js";
import { createNebula, hasVolume } from "./NebulaVolume.js";
import { createBlackHole, createComet, createGalaxy } from "./SkyVolumes.js";
import { volumesOn } from "./VolumeCore.js";

// Images des destinations (img/gen/)
const POI_IMAGES = {
  "orion-nebula": "orion",
  "pillars-of-creation": "pillars",
  "carina-nebula": "carina",
  "milky-way-core": "milkyway-core",
  "large-magellanic-cloud": "lmc",
  andromeda: "andromeda",
  "fornax-a": "fornax-a",
  "deep-field": "galaxies-atlas",
  "crab-nebula": "crab",
};

/**
 * Espace profond haute fidélité :
 * - Texture d'étoile ronde douce (aucun carré plat WebGL)
 * - Champ de 12 000 étoiles multi-spectrales en parallaxe 3D
 * - Nébuleuses procédurales fBM (filaments & nuages de gaz uniques par cible)
 * - Galaxies spirales volumétriques (disques de gaz + bras d'étoiles + bulbe brillant)
 * - Observatoire L2 détaillé : JWST (bouclier 5 couches + 18 miroirs hexagonaux dorés) + Nancy Grace Roman
 * - Champ Ultra-Profond avec mini-galaxies & anneaux d'Einstein (lentille gravitationnelle)
 * - Frontière de l'Héliopause lumineuse + traînées Warp dynamiques
 */
/** Voyager 1 en modèle simplifié : grande antenne, perches et disque d'or. */
function buildVoyager() {
  const probe = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x20242a });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8c268, metalness: 0.5, roughness: 0.35, emissive: 0x3a2a08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x565d68, roughness: 0.8, emissive: 0x14171c });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    probe.add(m);
    return m;
  };
  const dish = [...Array(12)].map((_, i) => new THREE.Vector2(i * 10, (i * i) / 4));
  add(new THREE.LatheGeometry(dish, 48), white, 0, 0, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(3, 3, 75, 6), dark, 0, 0, 40, Math.PI / 2);
  add(new THREE.CylinderGeometry(14, 14, 8, 24), white, 0, 0, 80, Math.PI / 2);
  add(new THREE.CylinderGeometry(46, 46, 30, 10), dark, 0, 0, -20, Math.PI / 2);
  add(new THREE.CircleGeometry(20, 40), gold, 0, -2, -36, 0, Math.PI);
  add(new THREE.RingGeometry(8, 9, 40), dark, 0, -2, -36.5, 0, Math.PI);
  add(new THREE.CylinderGeometry(1.8, 1.8, 300, 5), dark, -185, 0, -20, 0, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(14, 14, 14), white, -335, 0, -20);
  add(new THREE.CylinderGeometry(3, 3, 120, 6), dark, 95, -20, -20, 0, 0, Math.PI / 2 - 0.3);
  [0, 26, 52].forEach((d) => add(new THREE.CylinderGeometry(12, 12, 22, 10), dark, 140 + d, -35 - d * 0.31, -20, 0, 0, Math.PI / 2 - 0.3));
  add(new THREE.CylinderGeometry(2.5, 2.5, 110, 5), dark, 30, 70, -20, 0, 0, -0.5);
  add(new THREE.BoxGeometry(30, 20, 34), gold, 58, 122, -20);
  probe.rotation.set(-0.3, 2.55, 0.1);
  return probe;
}

const L2_DISTANCE = enUnites(1500000);
const SOLEIL_KM = 695700;
const TERRE_KM = 6371;
// Le fond étoilé est « à l'infini » : il suit la caméra
const CIEL = 1e5;
const L2_REDUCTION = 0.1;

export class DeepSpace {
  constructor(scene, destinations, sky = null) {
    this.scene = scene;
    this.sky = sky; // voûte étoilée, déformée par le trou noir
    this.destinations = destinations || [];
    this.poiObjects = [];
    this.heliopauseRadius = 120 * UA;
    this.clock = 0;

    this.starTex = this._createStarSpriteTexture();
    this.starPoints = null;
    this.warpLines = null;
    this.warpPositions = null;
    this.warpLocalCoords = [];

    this._buildDeepStarfield();
    this._buildHeliopauseBoundary();
    this._buildWarpStreaks();
    this._buildPointsOfInterest();
  }

  _createStarSpriteTexture() {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.18, "rgba(255, 255, 255, 0.92)");
    grad.addColorStop(0.45, "rgba(200, 225, 255, 0.28)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Génère une texture de nébuleuse filamenteuse (bruit doux multi-octaves).
   */
  _createNebulaTexture(primaryHex, secondaryHex, seed = 1) {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    const c1 = new THREE.Color(primaryHex);
    const c2 = new THREE.Color(secondaryHex);

    // Base douce
    const baseGrad = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
    baseGrad.addColorStop(
      0,
      `rgba(${Math.round(c1.r * 255)}, ${Math.round(c1.g * 255)}, ${Math.round(c1.b * 255)}, 0.4)`
    );
    baseGrad.addColorStop(
      0.28,
      `rgba(${Math.round(c1.r * 255)}, ${Math.round(c1.g * 255)}, ${Math.round(c1.b * 255)}, 0.45)`
    );
    baseGrad.addColorStop(
      0.62,
      `rgba(${Math.round(c2.r * 255)}, ${Math.round(c2.g * 255)}, ${Math.round(c2.b * 255)}, 0.16)`
    );
    baseGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Nuages & filaments superposés
    let s = seed * 9301 + 49297;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 18; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = rand() * 58;
      const x = 128 + Math.cos(ang) * dist;
      const y = 128 + Math.sin(ang) * dist;
      const r = 24 + rand() * 56;
      const mixC = c1.clone().lerp(c2, rand());
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(
        0,
        `rgba(${Math.round(mixC.r * 255)}, ${Math.round(mixC.g * 255)}, ${Math.round(mixC.b * 255)}, ${0.14 + rand() * 0.18})`
      );
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Génère une texture de disque galactique spirale (utile pour Andromède, Fornax A, LMC).
   */
  _createSpiralDiskTexture(coreHex, armHex, arms = 3) {
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    const cCore = new THREE.Color(coreHex);
    const cArm = new THREE.Color(armHex);
    const cx = size / 2;
    const cy = size / 2;

    // Halo du bulbe galactique
    const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 180);
    coreGrad.addColorStop(0, "rgba(255, 252, 240, 1)");
    coreGrad.addColorStop(
      0.14,
      `rgba(${Math.round(cCore.r * 255)}, ${Math.round(cCore.g * 255)}, ${Math.round(cCore.b * 255)}, 0.72)`
    );
    coreGrad.addColorStop(
      0.42,
      `rgba(${Math.round(cArm.r * 255)}, ${Math.round(cArm.g * 255)}, ${Math.round(cArm.b * 255)}, 0.18)`
    );
    coreGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = coreGrad;
    ctx.fillRect(0, 0, size, size);

    // Bras spiraux lumineux peints par points gazeux
    ctx.globalCompositeOperation = "lighter";
    for (let arm = 0; arm < arms; arm++) {
      const baseAngle = (arm / arms) * Math.PI * 2;
      for (let i = 0; i < 95; i++) {
        const t = i / 95;
        const r = 16 + t * 210;
        const angle = baseAngle + t * 3.9 + (Math.random() - 0.5) * 0.35;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        const blobR = 14 + t * 28;
        const mix = cCore.clone().lerp(cArm, Math.min(1, t * 1.15));
        const alpha = (1 - t) * 0.14;
        const g = ctx.createRadialGradient(x, y, 0, x, y, blobR);
        g.addColorStop(
          0,
          `rgba(${Math.round(mix.r * 255)}, ${Math.round(mix.g * 255)}, ${Math.round(mix.b * 255)}, ${alpha})`
        );
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, blobR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildDeepStarfield() {
    const starCount = 12000;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    const palette = [
      new THREE.Color(0x9bb0ff),
      new THREE.Color(0xcad7ff),
      new THREE.Color(0xf8f7ff),
      new THREE.Color(0xfff4ea),
      new THREE.Color(0xffd2a1),
      new THREE.Color(0xffb56b),
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 17000 + Math.pow(Math.random(), 0.72) * 320000;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = palette[Math.floor(Math.random() * palette.length)];
      const brightness = 0.45 + Math.pow(Math.random(), 0.7) * 0.65;
      colors[i * 3] = tint.r * brightness;
      colors[i * 3 + 1] = tint.g * brightness;
      colors[i * 3 + 2] = tint.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 620,
      map: this.starTex,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    mat.size *= CIEL;
    this.starPoints = new THREE.Points(geo, mat);
    this.starPoints.scale.setScalar(CIEL);
    this.starPoints.frustumCulled = false;
    this.scene.add(this.starPoints);
  }

  _buildHeliopauseBoundary() {
    this.heliopauseGroup = new THREE.Group();
    const unit = this.heliopauseRadius / 21000; // largeur des anneaux et des grains

    // Double anneau lumineux marquant la sortie du système solaire
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(
        this.heliopauseRadius - 55 * unit,
        this.heliopauseRadius + 55 * unit,
        160
      ).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x00d2ff,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.heliopauseGroup.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(
        this.heliopauseRadius - 260 * unit,
        this.heliopauseRadius - 230 * unit,
        160
      ).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xf5b041,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.heliopauseGroup.add(innerRing);

    // Particules du choc terminal solaire
    const pCount = 900;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const rad = this.heliopauseRadius + (Math.random() - 0.5) * 600 * unit;
      pPos[i * 3] = rad * Math.sin(ph) * Math.cos(th);
      pPos[i * 3 + 1] = rad * Math.cos(ph) * 0.45;
      pPos[i * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    const pMesh = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        size: 320 * unit,
        map: this.starTex,
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.heliopauseGroup.add(pMesh);

    this.scene.add(this.heliopauseGroup);
  }

  _buildWarpStreaks() {
    const count = 320;
    this.warpPositions = new Float32Array(count * 2 * 3);
    this.warpLocalCoords = [];

    for (let i = 0; i < count; i++) {
      this.warpLocalCoords.push({
        x: (Math.random() - 0.5) * 280,
        y: (Math.random() - 0.5) * 190,
        z: -Math.random() * 440,
        len: 10 + Math.random() * 28,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.warpPositions, 3)
    );

    const mat = new THREE.LineBasicMaterial({
      color: 0xa5e8ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.warpLines = new THREE.LineSegments(geo, mat);
    this.warpLines.frustumCulled = false;
    this.scene.add(this.warpLines);
  }

  _buildObservatoryL2(r) {
    const hub = new THREE.Group();

    // --- 1. James Webb Space Telescope (JWST) stylisé ---
    const jwst = new THREE.Group();
    jwst.position.set(-r * 0.28, 0, 0);

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0xb8c4d9,
      metalness: 0.85,
      roughness: 0.22,
      emissive: 0x162238,
      emissiveIntensity: 0.4,
    });

    // Bouclier solaire 5 couches en losange
    const kiteShape = new THREE.Shape();
    kiteShape.moveTo(0, r * 0.36);
    kiteShape.lineTo(r * 0.22, 0);
    kiteShape.lineTo(0, -r * 0.36);
    kiteShape.lineTo(-r * 0.22, 0);
    kiteShape.closePath();
    const layerGeo = new THREE.ExtrudeGeometry(kiteShape, {
      depth: 3.5,
      bevelEnabled: false,
    });
    layerGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 5; i++) {
      const layer = new THREE.Mesh(layerGeo, shieldMat);
      layer.position.y = -i * 11;
      layer.scale.setScalar(1 - i * 0.03);
      jwst.add(layer);
    }

    // 18 miroirs hexagonaux dorés JWST
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc43d,
      metalness: 0.95,
      roughness: 0.12,
      emissive: 0x804b00,
      emissiveIntensity: 0.5,
    });
    const hexGeo = new THREE.CylinderGeometry(r * 0.032, r * 0.032, 8, 6);
    hexGeo.rotateX(Math.PI / 2);
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(0, r * 0.16, 0);

    const spacing = r * 0.06;
    const rows = [
      [-1, 0, 1],
      [-1.5, -0.5, 0.5, 1.5],
      [-2, -1, 1, 2],
      [-1.5, -0.5, 0.5, 1.5],
      [-1, 0, 1],
    ];
    rows.forEach((cols, ri) => {
      cols.forEach((col) => {
        const hex = new THREE.Mesh(hexGeo, goldMat);
        hex.position.set(col * spacing, (ri - 2) * spacing * 0.88, 0);
        mirrorGroup.add(hex);
      });
    });
    jwst.add(mirrorGroup);

    // Mât trépied miroir secondaire
    const strutMat = new THREE.MeshBasicMaterial({ color: 0xdce6f2 });
    const secMirror = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.025, 12, 12),
      goldMat
    );
    secMirror.position.set(0, r * 0.16, r * 0.25);
    jwst.add(secMirror);

    const upVec = new THREE.Vector3(0, 1, 0);
    [
      [0, r * 0.29],
      [-r * 0.13, r * 0.05],
      [r * 0.13, r * 0.05],
    ].forEach(([sx, sy]) => {
      const start = new THREE.Vector3(sx, sy, 0);
      const end = secMirror.position.clone();
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.2, len, 6),
        strutMat
      );
      strut.position.copy(start).addScaledVector(dir, 0.5);
      strut.quaternion.setFromUnitVectors(upVec, dir.normalize());
      jwst.add(strut);
    });

    hub.add(jwst);

    // --- 2. Nancy Grace Roman Space Telescope ---
    const roman = new THREE.Group();
    roman.position.set(r * 0.34, r * 0.06, r * 0.08);
    roman.rotation.z = -0.18;

    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xe6eef7,
      metalness: 0.6,
      roughness: 0.28,
      emissive: 0x0d2138,
      emissiveIntensity: 0.35,
    });
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.095, r * 0.105, r * 0.44, 24),
      barrelMat
    );
    roman.add(barrel);

    // Collier doré + ouverture optique cyan
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.112, r * 0.112, r * 0.08, 24),
      goldMat
    );
    collar.position.y = -r * 0.08;
    roman.add(collar);

    const aperture = new THREE.Mesh(
      new THREE.CircleGeometry(r * 0.088, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x00d2ff })
    );
    aperture.position.y = r * 0.221;
    roman.add(aperture);

    // Panneaux solaires déployés
    const solarMat = new THREE.MeshStandardMaterial({
      color: 0x0d47a1,
      emissive: 0x0066aa,
      emissiveIntensity: 0.45,
      metalness: 0.7,
      roughness: 0.25,
    });
    [-1, 1].forEach((side) => {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(r * 0.36, 4, r * 0.12),
        solarMat
      );
      panel.position.set(side * r * 0.29, -r * 0.08, 0);
      roman.add(panel);
    });

    hub.add(roman);

    // Lumière locale d'éclairage des deux télescopes
    const obsLight = new THREE.PointLight(0xffffff, 2.2, r * 6, 0.8);
    obsLight.position.set(0, r * 0.6, r * 0.8);
    hub.add(obsLight);

    return hub;
  }

  _buildPointsOfInterest() {
    this.destinations.forEach((dest, idx) => {
      const group = new THREE.Group();
      // Vraie direction dans le ciel ; la distance suit la règle commune
      if (dest.position) group.position.set(...dest.position); // L2 : replacé près de la Terre à chaque image
      else group.position.copy(directionCeleste(dest.ra, dest.dec)).setLength(dest.au ? dest.au * UA : rayonProfond(dest.lightYears));
      // Un système planétaire est à la même échelle que le nôtre
      if (dest.category === "system") {
        const orbits = (dest.planets || []).map((p) => p.au * (1 + (p.e || 0)));
        // Une étoile seule : de quoi la voir en entier ; un astre minuscule garde une zone où s'arrêter
        dest.visualRadius = Math.max(
          (Math.max(0, dest.extentAu || 0, ...orbits) * UA) / 1.5, enUnites(dest.starRadius * SOLEIL_KM) * 2.2, 200);
      }

      const primaryColor = new THREE.Color(dest.color || "#00d2ff");
      const secondaryColor = new THREE.Color(dest.secondaryColor || "#ffffff");
      const r = dest.visualRadius || 2000;

      let spinner = null;
      let secondaryRing = null;
      let loadImage = null;
      let animate = null;
      let advance = null;
      let facing = null;
      let bodies = null;
      let local = null; // astre minuscule, montré à sa propre échelle
      let volume3D = null;

      if (dest.category === "observatory") {
        const station = this._buildObservatoryL2(r);
        group.add(station);
        spinner = station;

        const glowMat = new THREE.SpriteMaterial({
          map: this._createNebulaTexture(dest.color, dest.secondaryColor, idx + 1),
          transparent: true,
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const glow = new THREE.Sprite(glowMat);
        glow.scale.set(r * 5.2, r * 5.2, 1);
        group.add(glow);
      } else if (dest.category === "blackhole") {
        const hole = this._buildBlackHole(r, dest);
        group.add(hole.disk, hole.lens);
        spinner = hole.disk;
        secondaryRing = hole.lens;
        let flow = null; // le gaz tourne (js/AccretionFlow.js)
        // Sans volume : la vue d'artiste, toujours tournée vers la caméra, remplace le modèle simple
        const showView = () =>
          loadGen(dest.texture || "blackhole").then((tex) => {
            if (!tex) return;
            hole.disk.visible = false;
            hole.lens.children.forEach((c) => { c.visible = false; });
            const view = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
            view.scale.set(r * 2.9, r * 2.9, 1);
            flow = animateAccretion(view.material);
            hole.lens.add(view);
          });
        animate = (dt) => flow?.(dt);
        loadImage = () => {
          // TON 618 garde son propre portrait
          if (dest.texture || !volumesOn()) return showView();
          const real = createBlackHole(r, this.sky, () => {
            hole.disk.visible = hole.lens.visible = true;
            showView();
          });
          // En arrivant du système solaire, on voit le disque presque par la tranche, un peu penché
          const home = group.position.clone().negate().normalize();
          const axis = new THREE.Vector3(0, 1, 0).addScaledVector(home, -home.y).normalize();
          axis.addScaledVector(home, 0.16).normalize().applyAxisAngle(home, 0.14);
          real.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
          group.add(real.object);
          hole.disk.visible = hole.lens.visible = false;
        };
      } else if (dest.category === "system") {
        const system = this._buildStarSystem(r, dest);
        bodies = system.planets;
        group.add(system.group);
        advance = system.advance;
        animate = system.animate;
        facing = system.face;
        loadImage = system.load;
      } else if (dest.category === "comet") {
        const comet = this._buildComet(r, group.position);
        group.add(comet.group);
        animate = comet.animate;
        loadImage = () => {
          comet.load();
          if (!volumesOn()) return;
          const show = (on) => comet.halo.forEach((h) => { h.visible = on; });
          const real = createComet(r, () => show(true));
          real.object.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), group.position.clone().normalize());
          group.add(real.object);
          show(false);
        };
      } else if (dest.category === "asteroid") {
        local = createDidymos(group); // se place lui-même autour du Soleil
        advance = local.advance;
        facing = local.face;
        loadImage = local.load;
      } else if (dest.category === "probe") {
        group.add(buildVoyager());
      } else if (dest.category === "galaxy" || dest.category === "core") {
        const arms = dest.id === "andromeda" ? 3 : 4;
        const gGroup = new THREE.Group();

        // Disque gazeux spiralé peint en haute définition
        const diskTex = this._createSpiralDiskTexture(
          dest.color,
          dest.secondaryColor,
          arms
        );
        const disk = new THREE.Mesh(
          new THREE.PlaneGeometry(r * 2.5, r * 2.5).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            map: diskTex,
            transparent: true,
            opacity: 0.88,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        gGroup.add(disk);

        // 2 600 étoiles rondes douces réparties dans les bras spiraux
        const starCount = 2600;
        const gPos = new Float32Array(starCount * 3);
        const gCol = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i++) {
          const distRatio = Math.pow(Math.random(), 1.25);
          const dist = distRatio * r * 1.15;
          const armAngle = ((i % arms) / arms) * Math.PI * 2;
          const spinAngle = distRatio * 3.9;
          const scatter = (Math.random() - 0.5) * r * 0.22 * (0.35 + distRatio);

          gPos[i * 3] = Math.cos(armAngle + spinAngle) * dist + scatter;
          gPos[i * 3 + 1] = (Math.random() - 0.5) * r * 0.14 * (1 - distRatio * 0.6);
          gPos[i * 3 + 2] = Math.sin(armAngle + spinAngle) * dist + scatter;

          const mixed = primaryColor.clone().lerp(secondaryColor, distRatio);
          const b = 0.65 + Math.random() * 0.55;
          gCol[i * 3] = mixed.r * b;
          gCol[i * 3 + 1] = mixed.g * b;
          gCol[i * 3 + 2] = mixed.b * b;
        }

        const gGeo = new THREE.BufferGeometry();
        gGeo.setAttribute("position", new THREE.BufferAttribute(gPos, 3));
        gGeo.setAttribute("color", new THREE.BufferAttribute(gCol, 3));

        const stars = new THREE.Points(
          gGeo,
          new THREE.PointsMaterial({
            size: Math.max(30, r * 0.014),
            map: this.starTex,
            vertexColors: true,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        gGroup.add(stars);

        // Bulbe central rayonnant
        const coreSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this._createNebulaTexture(dest.color, dest.secondaryColor, idx + 7),
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        coreSprite.scale.set(r * 0.8, r * 0.8, 1);
        gGroup.add(coreSprite);

        // Disque incliné d'environ 35° par rapport à la ligne de visée depuis le système solaire
        const toHome = group.position.clone().negate().normalize();
        const side = new THREE.Vector3(0, 1, 0).cross(toHome).normalize();
        const normal = toHome.clone().applyAxisAngle(side, -0.62);
        const tilt = new THREE.Group();
        tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        tilt.add(gGroup);
        group.add(tilt);
        spinner = gGroup;

        loadImage = () =>
          loadGen(POI_IMAGES[dest.id]).then((tex) => {
            if (!tex) return;
            const flat = () => {
              disk.visible = true;
              disk.material.map = tex;
              // L'image reste en fond discret ; le relief vient des étoiles placées en 3D
              disk.material.opacity = 0.18;
              disk.material.needsUpdate = true;
              coreSprite.visible = false;
              stars.visible = false;
              gGroup.add(galaxyVolume(tex.image, r * 2.5, {
                map: this.starTex,
                bulge: dest.id === "fornax-a" ? 0.17 : 0.1,
                thin: dest.id === "fornax-a" ? 0.07 : 0.028,
              }));
            };
            if (!volumesOn()) return flat();
            const real = createGalaxy(dest.id, tex, r * 2.5, this.starTex, flat);
            gGroup.add(real.object);
            disk.visible = coreSprite.visible = stars.visible = false;
          });
      } else if (dest.category === "deepfield") {
        // Champ profond réaliste : mini-galaxies spirales + anneaux d'Einstein
        const fieldGroup = new THREE.Group();
        const hues = ["#c77dff", "#4cc9f0", "#ffd166", "#ff758f", "#90e0ef"];

        for (let i = 0; i < 42; i++) {
          const rad = Math.pow(Math.random(), 0.72) * r * 1.15;
          const th = Math.random() * Math.PI * 2;
          const ph = Math.acos(2 * Math.random() - 1);
          const colA = hues[i % hues.length];
          const colB = hues[(i + 2) % hues.length];
          const mini = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map:
                i % 3 === 0
                  ? this._createSpiralDiskTexture(colA, colB, 2)
                  : this._createNebulaTexture(colA, colB, i + 11),
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          const s = r * (0.14 + Math.random() * 0.22);
          mini.scale.set(s, s, 1);
          mini.position.set(
            rad * Math.sin(ph) * Math.cos(th),
            rad * Math.cos(ph),
            rad * Math.sin(ph) * Math.sin(th)
          );
          fieldGroup.add(mini);
        }

        loadImage = () =>
          loadGen(POI_IMAGES[dest.id]).then((atlas) => {
            if (!atlas) return;
            fieldGroup.children.forEach((mini, i) => {
              const tex = atlas.clone();
              tex.repeat.set(0.25, 0.25);
              tex.offset.set((i % 4) * 0.25, (Math.floor(i / 4) % 4) * 0.25);
              tex.needsUpdate = true;
              mini.material.map = tex;
              mini.material.rotation = Math.random() * Math.PI * 2;
              mini.material.opacity = 1;
              mini.material.needsUpdate = true;
            });
          });

        group.add(fieldGroup);
        spinner = fieldGroup;

        // Anneaux d'Einstein (lentille gravitationnelle)
        const lensGroup = new THREE.Group();
        const lens1 = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.62, 7, 12, 96),
          new THREE.MeshBasicMaterial({
            color: primaryColor,
            transparent: true,
            opacity: 0.3,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const lens2 = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.44, 5, 12, 96),
          new THREE.MeshBasicMaterial({
            color: secondaryColor,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        lensGroup.add(lens1, lens2);
        group.add(lensGroup);
        secondaryRing = lensGroup;
      } else {
        // Nébuleuse multicouche filamenteuse (Carène, Orion, Piliers de la Création)
        const tex1 = this._createNebulaTexture(
          dest.color,
          dest.secondaryColor,
          idx * 3 + 1
        );
        const tex2 = this._createNebulaTexture(
          dest.secondaryColor,
          dest.color,
          idx * 3 + 2
        );

        const nebGroup = new THREE.Group();
        const makeLayer = (map, scale, opacity, x, y, z) => {
          const s = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map,
              transparent: true,
              opacity,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          s.scale.set(r * scale, r * scale, 1);
          s.position.set(x * r, y * r, z * r);
          nebGroup.add(s);
          return s;
        };
        // Une image principale centrée, deux voiles très discrets pour la parallaxe
        const main = makeLayer(tex1, 2.4, 0.6, 0, 0, 0);
        const veils = [
          makeLayer(tex2, 1.7, 0.14, -0.3, 0.12, -0.35),
          makeLayer(tex2, 1.3, 0.1, 0.34, -0.16, 0.35),
        ];
        const loadRelief = POI_IMAGES[dest.id] && (() =>
          loadGen(POI_IMAGES[dest.id]).then((tex) => {
            if (!tex) return;
            main.material.map = tex;
            main.material.opacity = 0.4;
            main.material.needsUpdate = true;
            veils.forEach((v) => { v.visible = false; });
            // Le relief ne tourne pas : sa face avant regarde le système solaire
            const volume = nebulaVolume(tex.image, r * 2.4, { map: this.starTex, shell: dest.category === "remnant" });
            volume.lookAt(group.position.clone().negate());
            group.add(volume);
            // Vue de face, l'image garde ses détails ; de côté, elle s'efface au profit du relief
            const home = group.position.clone().negate().normalize();
            const view = new THREE.Vector3();
            facing = (camera) => {
              const d = view.copy(camera.position).sub(group.position).normalize().dot(home);
              main.material.opacity = 0.03 + 0.37 * THREE.MathUtils.smoothstep(d, 0.5, 0.98);
            };
          }));
        loadImage = loadRelief;
        if (hasVolume(dest.id)) {
          // Vrai volume ; l'ancien relief ne sert que si les données manquent ou si l'appareil peine
          const fallBack = () => {
            volume3D = null;
            nebGroup.visible = true;
            loadRelief();
          };
          loadImage = () =>
            createNebula(dest.id, r * 2.4, dest.color, fallBack).then((nebula) => {
              volume3D = nebula;
              nebula.object.lookAt(group.position.clone().negate());
              group.add(nebula.object);
              nebGroup.visible = false;
            }).catch((err) => {
              console.warn("Nébuleuse en volume indisponible :", err);
              fallBack();
            });
        }

        // Le pulsar au cœur du reste de supernova
        if (dest.category === "remnant") {
          const pulsar = this._glow(0xdff6ff, r * 0.12);
          pulsar.renderOrder = 2;
          group.add(pulsar);
          animate = (dt, time) => { pulsar.material.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(time * 11)) ** 4; };
        }

        // Jeunes étoiles : beaucoup de petites, quelques grosses
        [[170, r * 0.011], [14, r * 0.03]].forEach(([pCount, size]) => {
          const pPos = new Float32Array(pCount * 3);
          const pCol = new Float32Array(pCount * 3);
          for (let i = 0; i < pCount; i++) {
            pPos[i * 3] = (Math.random() - 0.5) * r * 1.8;
            pPos[i * 3 + 1] = (Math.random() - 0.5) * r * 1.4;
            pPos[i * 3 + 2] = (Math.random() - 0.5) * r * 1.8;
            const tint = new THREE.Color(0xffffff).lerp(
              i % 2 === 0 ? primaryColor : secondaryColor,
              0.35
            );
            pCol.set([tint.r, tint.g, tint.b], i * 3);
          }
          const pGeo = new THREE.BufferGeometry();
          pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
          pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
          nebGroup.add(
            new THREE.Points(
              pGeo,
              new THREE.PointsMaterial({
                size,
                map: this.starTex,
                vertexColors: true,
                transparent: true,
                opacity: 0.85,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              })
            )
          );
        });

        group.add(nebGroup);
        spinner = nebGroup;
      }

      // Balise holographique fine visible de loin
      const beaconRing = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.16, r * 1.22, 96),
        new THREE.MeshBasicMaterial({
          color: primaryColor,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beaconRing.rotation.x = Math.PI / 2;
      beaconRing.visible = !bodies && !local; // un système a déjà ses orbites pour repères, un astéroïde son point lumineux
      group.add(beaconRing);

      this.scene.add(group);
      // L'observatoire est à côté de la Terre : réduit, pour ne pas l'écraser
      const nearEarth = dest.category === "observatory";
      if (nearEarth) {
        group.scale.setScalar(L2_REDUCTION);
        dest.visualRadius = r * L2_REDUCTION;
      }
      this.poiObjects.push({
        bodies,
        local,
        nearEarth,
        data: dest,
        mesh: group,
        spinner,
        animate,
        advance,
        face: (camera) => facing?.(camera),
        densityAt: (position) => volume3D?.densityAt(position),
        beaconRing,
        secondaryRing,
        interactionRadius: nearEarth ? 400 : Math.max(2600, r * 3.6),
        load: () => {
          if (loadImage) loadImage();
          loadImage = null;
        },
      });
    });
  }

  _glow(color, size, opacity = 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.starTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sprite.scale.set(size, size, 1);
    return sprite;
  }

  /** Trou noir : ombre, anneau de photons face à la caméra et disque d'accrétion incliné. */
  _buildBlackHole(r, dest) {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const ctx = c.getContext("2d");
    for (let i = 0; i < 520; i++) {
      const k = Math.random();
      const start = Math.random() * Math.PI * 2;
      ctx.strokeStyle = `hsla(${48 - k * 34}, 100%, ${80 - k * 45}%, ${0.55 * (1 - k * 0.6)})`;
      ctx.lineWidth = 1 + Math.random() * 4;
      ctx.beginPath();
      ctx.arc(256, 256, 108 + k * 140, start, start + 0.5 + Math.random() * 2.5);
      ctx.stroke();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const disk = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 2.6, r * 2.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    disk.add(plate);
    disk.rotation.set(0.28, 0, 0.12);

    const lens = new THREE.Group();
    lens.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.4, 48, 48), new THREE.MeshBasicMaterial({ color: 0x000000 })));
    const ring = (radius, tube, color, opacity) => new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube, 16, 128),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    lens.add(
      ring(r * 0.43, r * 0.014, new THREE.Color(dest.secondaryColor), 0.95),
      ring(r * 0.5, r * 0.05, new THREE.Color(dest.color), 0.45),
      this._glow(new THREE.Color(dest.color), r * 2.4, 0.18)
    );
    return { disk, lens };
  }

  /** Un autre système : son étoile et ses planètes, décrites dans destinations.json. */
  _buildStarSystem(r, dest) {
    const group = new THREE.Group();
    // Étoile, planètes et orbites : tailles et distances réelles
    const starRadius = enUnites(dest.starRadius * SOLEIL_KM);
    const close = []; // ce qui ne se voit que de près : inutile de le dessiner d'ailleurs
    const animated = [];
    const facing = [];

    /** Un astre qui brille : sa surface, sa lueur, et ce qui l'entoure s'il est extrême. */
    const shine = (data, radius) => {
      const holder = new THREE.Group();
      const tint = data.starTint || "#ff5a2e";
      if (data.surface === "blackhole") {
        const hole = buildAccretion(radius);
        holder.add(hole.group);
        close.push(hole.group);
        animated.push(hole.animate);
        facing.push(hole.face);
        return holder;
      }
      const star = buildStarSurface({ radius, kind: data.surface, tint, flat: data.flat, seed: radius % 7 });
      const compact = data.surface === "compact";
      const glow = this._glow(tint, radius * (compact ? 22 : data.surface === "wolfrayet" ? 7 : 4.7), compact ? 0.8 : 0.55);
      glow.renderOrder = -2;
      holder.add(star.mesh, glow);
      close.push(star.mesh, glow);
      animated.push(star.animate);
      const extra = data.extreme === "pulsar" ? buildPulsar(tint) : data.extreme === "magnetar" ? buildMagnetar(tint) : null;
      if (extra) {
        holder.add(extra.group);
        close.push(extra.group);
        animated.push(extra.animate);
      }
      return holder;
    };

    const starDot = createDot(dest.color || 0xff6b3d, starRadius < 10 ? 0.03 : 0.045, starRadius);
    const center = shine(dest, starRadius);
    center.add(starDot);
    group.add(center);

    const planets = (dest.planets || []).map((data, i) => {
      const orbit = data.au * UA;
      const e = data.e || 0;
      // L'étoile est à un foyer de l'ellipse
      const place = (a, target) => target.set((Math.cos(a) - e) * orbit, 0, -Math.sin(a) * Math.sqrt(1 - e * e) * orbit);
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([...Array(1025)].map((_, k) => place((k / 1024) * Math.PI * 2, new THREE.Vector3()))),
        new THREE.LineBasicMaterial({ color: 0xffb59a, transparent: true, opacity: 0.35, depthWrite: false })
      );
      const color = new THREE.Color(data.color);
      const radius = enUnites(data.radiusKm || (data.starRadius ? data.starRadius * SOLEIL_KM : data.earthRadius * TERRE_KM));
      let mesh;
      if (data.surface) mesh = shine(data, radius);
      else {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 48, 48),
          new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: color, emissiveIntensity: 0.25 })
        );
        // Une planète encore brûlante rayonne d'elle-même
        if (data.glow) mesh.add(this._glow(data.color, radius * 4.2, data.glow * 0.5));
      }
      const dot = createDot(data.surface ? data.color : 0xffe4d2, data.surface ? 0.028 : 0.013, radius);
      mesh.add(dot);
      if (data.stream) {
        const stream = buildGasStream(orbit - starRadius * 0.96, starRadius * 0.16, dest.color);
        mesh.add(stream.mesh);
        close.push(stream.mesh);
        animated.push(stream.animate);
        facing.push(() => { stream.mesh.rotation.y = Math.PI + Math.atan2(-mesh.position.z, mesh.position.x); });
      }
      group.add(line, mesh);
      return { data, key: data.key || data.letter, mesh, line, dot, radius, orbit, e, place, mean: data.phase ?? i * 2.4 };
    });
    const discs = (dest.discs || (dest.disc ? [dest.disc] : [])).map((d) => buildDustDisc(d));
    if (discs.length) group.add(...discs);
    if (dest.shell) {
      // Les nuages de gaz et de poussière rejetés par une étoile en fin de vie
      for (let k = 0; k < 9; k++) {
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this._createNebulaTexture(dest.shell, dest.secondaryColor, k + 3),
          transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, rotation: k * 1.7,
        }));
        const size = starRadius * (3 + (k % 4) * 0.9);
        puff.scale.set(size, size, 1);
        puff.position.set(Math.cos(k * 2.4), Math.sin(k * 1.9) * 0.7, Math.sin(k * 2.4)).multiplyScalar(starRadius * (1.5 + (k % 3) * 0.5));
        group.add(puff);
        close.push(puff);
      }
    }
    // Une année par « days » jours simulés ; sur une ellipse, plus vite près de l'étoile (équation de Kepler)
    const advance = (hours) => planets.forEach((p) => {
      p.mean += (2 * Math.PI * hours) / (p.data.days * 24);
      let a = p.mean;
      for (let k = 0; p.e && k < 6; k++) a -= (a - p.e * Math.sin(a) - p.mean) / (1 - p.e * Math.cos(a));
      p.place(a, p.mesh.position);
    });
    advance(0);
    const at = new THREE.Vector3();
    const reach = Math.max(r * 40, starRadius * 60);
    const face = (camera) => {
      const distance = camera.position.distanceTo(group.getWorldPosition(at));
      // Les étoiles sont rapprochées sur l'échelle logarithmique : hors de chez elle, une géante doit rester un point
      const home = chezEtoile(this.poiObjects.find((p) => p.data === dest), camera.position, this.poiObjects);
      const near = home && distance < r * 40;
      discs.forEach((disc) => { disc.visible = near; });
      close.forEach((object) => { object.visible = home && distance < reach; });
      if (home) facing.forEach((turn) => turn(camera));
      planets.forEach((p) => {
        p.line.visible = near;
        const gap = p.mesh.getWorldPosition(at).distanceTo(camera.position);
        p.line.material.opacity = 0.75 * THREE.MathUtils.smoothstep(gap / Math.max(p.radius, 12), 20, 80);
        p.dot.userData.update(camera, r * 40);
      });
      starDot.userData.update(camera);
      if (!home) {
        starDot.visible = true;
        starDot.material.opacity = 1;
      }
      // De loin, la sphère ne fait que quelques pixels et se dispute la profondeur avec
      // son point lumineux : l'étoile clignote. Le point et le halo suffisent alors.
      center.children[0].visible &&= starDot.material.opacity < 0.99;
    };
    const animate = (dt) => { if (close.some((object) => object.visible)) animated.forEach((play) => play(dt)); };
    const load = () => planets.filter((p) => p.data.texture).forEach((p) =>
      loadGen(p.data.texture).then((tex) => {
        if (!tex) return;
        const m = p.mesh.material;
        m.map = m.emissiveMap = tex;
        m.color.set(0xffffff);
        m.emissive.set(0xffffff);
        m.emissiveIntensity = p.data.glow ?? 0.35;
        m.needsUpdate = true;
      }));
    // L'étoile centrale se visite comme ses planètes
    const heart = {
      key: "star", center: true, mesh: center, radius: starRadius,
      data: { letter: "★", name: dest.starName, color: dest.starTint || dest.color, temp: dest.starTemp, kind: dest.starKind, spin: dest.starSpin, surface: dest.surface || "dwarf" },
    };
    return { group, advance, face, load, animate, planets: [heart, ...planets] };
  }

  /** Comète : noyau irrégulier et queue poussée à l'opposé du Soleil. */
  _buildComet(r, position) {
    const group = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(r * 0.32, 4);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const bump = 1 + 0.22 * Math.sin(v.x * 0.11) * Math.cos(v.y * 0.13) + 0.12 * Math.sin(v.z * 0.21 + v.x * 0.07);
      pos.setXYZ(i, v.x * bump * 1.5, v.y * bump * 0.85, v.z * bump);
    }
    geo.computeVertexNormals();
    const nucleus = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x6b625a, roughness: 1, emissive: 0x171412, flatShading: true }));
    const coma = this._glow(0x9be7ff, r * 2.2, 0.28);
    group.add(nucleus, coma);

    const away = position.clone().normalize();
    const count = 1400;
    const points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const d = Math.pow(Math.random(), 1.6);
      const spread = r * (0.15 + d * 0.9);
      v.copy(away).multiplyScalar(r * (0.4 + d * 6));
      v.x += (Math.random() - 0.5) * spread;
      v.y += (Math.random() - 0.5) * spread;
      v.z += (Math.random() - 0.5) * spread;
      points.set([v.x, v.y, v.z], i * 3);
    }
    const tail = new THREE.BufferGeometry();
    tail.setAttribute("position", new THREE.BufferAttribute(points, 3));
    const dust = new THREE.Points(tail, new THREE.PointsMaterial({
      size: r * 0.11, map: this.starTex, color: 0xbfe9ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    group.add(dust);
    const load = () =>
      loadGen("comet").then((tex) => {
        if (!tex) return;
        nucleus.material.map = tex;
        nucleus.material.color.set(0xffffff);
        nucleus.material.emissive.set(0x222428);
        nucleus.material.needsUpdate = true;
      });
    return { group, load, halo: [coma, dust], animate: (dt) => { nucleus.rotation.y += dt * 0.2; nucleus.rotation.x += dt * 0.07; } };
  }

  /** Avant le vaisseau : ce qui tourne autour d'un astre, en heures simulées. */
  advance(hours, when) {
    this.poiObjects.forEach((poi) => poi.advance?.(hours, when));
    this.followEarth();
  }

  update(dt, ship, camera) {
    this.clock += dt;
    this.starPoints.position.copy(camera.position);
    // Depuis une autre étoile, la frontière du système solaire n'est plus visible
    this.heliopauseGroup.visible = camera.position.length() < this.heliopauseRadius * 1.4;

    if (this.heliopauseGroup) {
      this.heliopauseGroup.rotation.y += dt * 0.015;
    }

    this.poiObjects.forEach((poi, idx) => {
      // Chargement à la demande quand le vaisseau approche
      if (ship && ship.group.position.distanceTo(poi.mesh.position) < (poi.data.visualRadius || 2000) * 8) {
        poi.load();
      }
      poi.animate?.(dt, this.clock);
      if (camera) poi.face?.(camera);
      if (poi.spinner) {
        poi.spinner.rotation.y +=
          dt * (poi.data.category === "observatory" ? 0.28 : 0.035);
      }
      if (poi.beaconRing) {
        poi.beaconRing.rotation.z -= dt * 0.22;
        const pulse = 1 + Math.sin(this.clock * 2.2 + idx) * 0.035;
        poi.beaconRing.scale.set(pulse, pulse, 1);
        // La balise sert de repère de loin : elle s'efface à l'approche
        if (ship) {
          const d = ship.group.position.distanceTo(poi.mesh.position) / (poi.data.visualRadius || 2000);
          poi.beaconRing.material.opacity = 0.16 * THREE.MathUtils.smoothstep(d, 3.6, 6);
        }
      }
      if (poi.secondaryRing) {
        poi.secondaryRing.lookAt(camera.position);
      }
    });

    if (this.warpLines && ship) {
      const speedFactor = ship.isWarping
        ? 1.0
        : ship.isBoosting
        ? Math.min(0.85, ship.speed / ship.boostMaxSpeed)
        : Math.max(0, (ship.speed - 450) / 3500);

      this.warpLines.material.opacity = THREE.MathUtils.lerp(
        this.warpLines.material.opacity,
        speedFactor * 0.78,
        Math.min(1, dt * 6)
      );
      this.warpLines.material.color.setHex(
        ship.isWarping ? 0xdcecff : 0xa5e8ff
      );

      if (this.warpLines.material.opacity > 0.02) {
        const pos = this.warpLines.geometry.attributes.position.array;
        // Traits calculés dans le repère du vaisseau, pour rester précis très loin du Soleil
        this.warpLines.position.copy(ship.group.position);
        this.warpLines.quaternion.copy(ship.group.quaternion);
        const advance = dt * (ship.isWarping ? 680 : ship.isBoosting ? 380 : 140);

        this.warpLocalCoords.forEach((s, i) => {
          s.z += advance;
          if (s.z > 40) {
            s.z = -390 - Math.random() * 60;
            s.x = (Math.random() - 0.5) * 280;
            s.y = (Math.random() - 0.5) * 190;
          }
          const length = s.len * (ship.isWarping ? 3.5 : ship.isBoosting ? 1.9 : 0.7);
          pos.set([s.x, s.y, s.z, s.x, s.y, s.z - length], i * 6);
        });
        this.warpLines.geometry.attributes.position.needsUpdate = true;
      }
    }
  }

  /** Le point L2 accompagne la Terre, du côté opposé au Soleil. */
  followEarth() {
    if (!this.earth) return;
    this.poiObjects.forEach((poi) => {
      if (!poi.nearEarth) return;
      const p = this.earth.position;
      poi.mesh.position.copy(p).addScaledVector(p.clone().normalize(), L2_DISTANCE);
    });
  }

  getSectorName(position) {
    const dist = position.length();
    if (dist < 30 * UA) return tr("SYSTÈME SOLAIRE", "SOLAR SYSTEM");
    if (dist < 50 * UA) return tr("CEINTURE DE KUIPER", "KUIPER BELT");
    if (dist < this.heliopauseRadius) return tr("HÉLIOSPHÈRE EXTERNE", "OUTER HELIOSPHERE");
    if (dist < rayonProfond(100000)) return tr("ESPACE INTERSTELLAIRE", "INTERSTELLAR SPACE");
    return tr("ESPACE EXTRAGALACTIQUE", "EXTRAGALACTIC SPACE");
  }
}
