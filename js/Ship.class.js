import * as THREE from "three";
import { loadGen, upgrade } from "./TextureLibrary.js";
import { settings } from "./Settings.js";
import { formatVitesse, KM_PAR_UNITE } from "./Echelle.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/**
 * Vaisseau d'exploration spatiale « SolarSys N-01 » — silhouette aérodynamique haute fidélité.
 * - Fuselage profilé en courbe organique (LatheGeometry elliptique lissée)
 * - Chines de raccordement fuselage-ailes + ailes double-delta profilées avec léger dièdre
 * - Bouclier thermique ventral en tuiles céramiques (visible lors du décollage vertical)
 * - Verrière panoramique goutte d'eau avec arceaux titane & cockpit éclairé
 * - Nacelles moteurs carénées avec tuyères à pétales articulés & triple panache plasma
 * - Double dérive en V inclinée à 32° + winglets + antenne dorsale dorée (hommage JWST/Roman)
 * - PBR procédural 1024×1024 (albedo + bump + roughness) avec livrée cyan/or & marquages
 */
// Durées du saut hyperespace (en secondes)
const WARP_CHARGE = 1.15;
const WARP_EXIT = 0.75;
const MAX_PITCH = Math.PI * 0.47;

export class Spaceship {
  constructor(renderer = null) {
    this.group = new THREE.Group();
    this.visualGroup = new THREE.Group();
    this.group.add(this.visualGroup);

    // Position spatiale par défaut (après sortie d'orbite)
    this.group.position.set(2.2e6, 1.2e7, 3.4e7);
    this.yaw = Math.PI * 0.05;
    this.pitch = -0.05;
    this.roll = 0;

    // État physique
    this.speed = 0;
    this.velocity = new THREE.Vector3();
    this.baseMaxSpeed = 1600;
    this.boostMaxSpeed = 8000; // turbo près d'un astre (environ la moitié de la vitesse de la lumière)
    this.boostReach = 2.2; // loin de tout : vitesse = distance à l'astre le plus proche × ce facteur
    this.boostRamp = 3.5; // montée en régime
    this.acceleration = 2200;
    // Turbo : plus l'astre le plus proche est loin (gap, en unités), plus il peut aller vite
    this.gap = 0;
    this.boostCap = this.boostMaxSpeed;
    this.kmPerUnit = KM_PAR_UNITE;
    this.warpText = "";
    this.drag = 2.6;
    this.turnSpeed = 1.65;
    this.pitchSpeed = 1.1;

    // Mode Boost / Warp / Lancement
    this.isBoosting = false;
    this.isWarping = false;
    this.launchFlameLevel = 0;
    this.warpTarget = null;
    this.warpCallback = null;
    this.warpStartPos = new THREE.Vector3();
    this.warpProgress = 0;
    this.warpDuration = 2.2;
    this.warpPhase = null; // charge | tunnel | exit
    this.warpPhaseT = 0;
    this.throttle = 0;
    this.isBraking = false;
    this.snapCamera = false;
    this._camShipPos = null;

    // Clavier
    this.keys = new Set();
    // Manette (voir Gamepad.js), de -1 à 1
    this.axes = { turn: 0, pitch: 0, lift: 0, throttle: 0, boost: false, brake: false };
    // Cap fixé : { aim, left, release }, tenu tant que le pilote ne tourne pas
    this.course = null;
    this.docked = false;
    this.climb = 0;
    this.ringGuide = null; // dans les anneaux de Saturne (VolAnneaux.js) : { speed, normal, height, hold }
    this.lean = 0; // inclinaison pour rester à plat sur les anneaux

    // Éléments animés
    this.thrusterPlumes = [];
    this.turbineRings = [];
    this.engineHalos = [];
    this.strobeMeshes = [];
    this.warpShield = null;
    this.engineTrail = null;
    this.trailCount = 140;
    this.trailPositions = new Float32Array(this.trailCount * 3);
    this.trailWorld = new Float64Array(this.trailCount * 3); // positions absolues, en double précision
    this.trailColors = new Float32Array(this.trailCount * 3);
    this.trailAges = new Float32Array(this.trailCount);
    this.trailHead = 0;
    this.trailSpawnAccum = 0;
    this.clock = 0;

    // Vecteurs réutilisables
    this._forward = new THREE.Vector3();
    this._camOffset = new THREE.Vector3();
    this._camLookAt = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");
    this._nozzleWorld = new THREE.Vector3();

    this.envMap = this._createEnvironment(renderer);

    this._buildModel();
    this._bindEvents();
    this.updateTransform();
  }

  _createEnvironment(renderer) {
    if (!renderer) return null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      return env;
    } catch (err) {
      console.warn("Environnement PBR indisponible:", err);
      return null;
    }
  }

  _createHullTextures() {
    const size = 1024;

    const albedoC = document.createElement("canvas");
    albedoC.width = size;
    albedoC.height = size;
    const ctx = albedoC.getContext("2d");

    const bumpC = document.createElement("canvas");
    bumpC.width = size;
    bumpC.height = size;
    const bctx = bumpC.getContext("2d");

    const roughC = document.createElement("canvas");
    roughC.width = size;
    roughC.height = size;
    const rctx = roughC.getContext("2d");

    // Base céramique blanc-titane satiné (look vaisseau spatial moderne)
    ctx.fillStyle = "#e6ecf2";
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = "#888888";
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#5a5a5a";
    rctx.fillRect(0, 0, size, size);

    // Panneaux aérospatiaux subtilement nuancés
    for (let y = 0; y < size; y += 128) {
      for (let x = 0; x < size; x += 128) {
        const delta = Math.floor(Math.random() * 18) - 6;
        const base = 224 + delta;
        ctx.fillStyle = `rgb(${base - 4}, ${base}, ${base + 6})`;
        ctx.fillRect(x + 3, y + 3, 122, 122);

        const rv = 70 + Math.floor(Math.random() * 35);
        rctx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
        rctx.fillRect(x + 3, y + 3, 122, 122);
      }
    }

    // Livrée élégante : graphite profond + accent bleu cyan + or Nancy Grace Roman
    const paintLivery = () => {
      ctx.fillStyle = "#162130";
      ctx.fillRect(0, 410, size, 58);
      ctx.fillStyle = "#00c8ff";
      ctx.fillRect(0, 468, size, 16);
      ctx.fillStyle = "#f5b041";
      ctx.fillRect(0, 492, size, 12);
    };
    paintLivery();

    // Fines marques d'usure atmosphérique
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, "rgba(255,255,255,0.08)");
    grad.addColorStop(0.75, "rgba(30,45,65,0.04)");
    grad.addColorStop(1, "rgba(18,24,34,0.18)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Jointures nettes & micro-rivets
    ctx.strokeStyle = "rgba(28, 42, 60, 0.36)";
    ctx.lineWidth = 2.5;
    bctx.strokeStyle = "#363636";
    bctx.lineWidth = 4;
    for (let i = 0; i <= size; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i, size); bctx.stroke();
      bctx.beginPath(); bctx.moveTo(0, i); bctx.lineTo(size, i); bctx.stroke();
    }

    ctx.fillStyle = "rgba(40, 56, 78, 0.35)";
    bctx.fillStyle = "#d4d4d4";
    for (let y = 16; y < size; y += 128) {
      for (let x = 16; x < size; x += 128) {
        [[0, 0], [96, 0], [0, 96], [96, 96]].forEach(([ox, oy]) => {
          ctx.beginPath(); ctx.arc(x + ox, y + oy, 2.2, 0, Math.PI * 2); ctx.fill();
          bctx.beginPath(); bctx.arc(x + ox, y + oy, 2.8, 0, Math.PI * 2); bctx.fill();
        });
      }
    }

    const wrap = (c, isColor = false) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };

    const textures = {
      map: wrap(albedoC, true),
      bumpMap: wrap(bumpC, false),
      roughnessMap: wrap(roughC, false),
    };
    // Coque HD dessinée dans les mêmes canvas : la livrée reste par-dessus
    Promise.all([loadGen("hull"), loadGen("hull-bump"), loadGen("hull-rough")]).then((hd) => {
      if (hd.some((t) => !t)) return;
      ctx.drawImage(hd[0].image, 0, 0, size, size);
      paintLivery();
      bctx.drawImage(hd[1].image, 0, 0, size, size);
      rctx.drawImage(hd[2].image, 0, 0, size, size);
      Object.values(textures).forEach((t) => (t.needsUpdate = true));
    });
    return textures;
  }

  _createHeatshieldTexture() {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#181d25";
    ctx.fillRect(0, 0, size, size);

    // Tuiles hexagonales / rectangulaires en quinconce façon bouclier thermique
    const tw = 32;
    const th = 24;
    for (let row = 0; row < size / th; row++) {
      const offset = (row % 2) * (tw / 2);
      for (let col = -1; col < size / tw + 1; col++) {
        const v = 22 + Math.floor(Math.random() * 18);
        ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
        ctx.fillRect(col * tw + offset + 1.5, row * th + 1.5, tw - 3, th - 3);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 3);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _createParticleTexture() {
    const size = 64;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.28, "rgba(180,235,255,0.88)");
    grad.addColorStop(1, "rgba(0,110,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  _buildModel() {
    const hullTex = this._createHullTextures();
    const tileTex = this._createHeatshieldTexture();
    const env = this.envMap;

    const applyEnv = (mat, intensity = 1.0) => {
      if (env) {
        mat.envMap = env;
        mat.envMapIntensity = intensity;
      }
      return mat;
    };

    const hullMat = applyEnv(new THREE.MeshPhysicalMaterial({
      map: hullTex.map,
      bumpMap: hullTex.bumpMap,
      bumpScale: 0.055,
      roughnessMap: hullTex.roughnessMap,
      metalness: 0.62,
      roughness: 0.28,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
    }), 1.15);

    const darkAlloyMat = applyEnv(new THREE.MeshStandardMaterial({
      color: 0x1d2735,
      bumpMap: hullTex.bumpMap,
      bumpScale: 0.04,
      metalness: 0.82,
      roughness: 0.28,
    }), 1.25);

    const thermalMat = applyEnv(new THREE.MeshStandardMaterial({
      map: tileTex,
      metalness: 0.28,
      roughness: 0.68,
    }), 0.8);

    const goldMat = applyEnv(new THREE.MeshStandardMaterial({
      color: 0xf6b94c,
      metalness: 0.95,
      roughness: 0.14,
      emissive: 0x5c3600,
      emissiveIntensity: 0.28,
    }), 1.5);

    const canopyMat = applyEnv(new THREE.MeshPhysicalMaterial({
      color: 0x0e8fc7,
      metalness: 0.22,
      roughness: 0.04,
      // Pas de `transmission` : three.js redessinerait toute la scène une seconde fois à chaque image
      transparent: true,
      opacity: 0.72,
      ior: 1.45,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      emissive: 0x05283d,
      emissiveIntensity: 0.55,
    }), 1.6);

    const accentCyanMat = new THREE.MeshBasicMaterial({
      color: 0x22e3ff,
    });

    const accentGoldMat = new THREE.MeshBasicMaterial({
      color: 0xffc65c,
    });

    upgrade(thermalMat, "map", "heatshield", { repeat: [1, 2] });
    upgrade(thermalMat, "bumpMap", "heatshield-bump", { repeat: [1, 2], color: false }, () => {
      thermalMat.bumpScale = 0.05;
    });

    // Convention : avant du vaisseau vers -Z

    // === 1. FUSELAGE ORGANIQUE PROFILÉ (LatheGeometry lissée) ===
    const profilePts = [
      new THREE.Vector2(0.0, 9.2),    // pointe nez
      new THREE.Vector2(0.22, 8.6),
      new THREE.Vector2(0.62, 7.2),
      new THREE.Vector2(1.08, 5.2),
      new THREE.Vector2(1.48, 3.0),
      new THREE.Vector2(1.78, 0.8),
      new THREE.Vector2(1.92, -1.6),
      new THREE.Vector2(1.88, -3.6),
      new THREE.Vector2(1.72, -5.1),
      new THREE.Vector2(1.38, -5.9),  // arrière effilé
      new THREE.Vector2(0.0, -6.05),
    ];
    const fuselageGeo = new THREE.LatheGeometry(profilePts, 36);
    // Oriente la pointe vers -Z (rotateX(-Math.PI/2) envoie +Y -> -Z)
    fuselageGeo.rotateX(-Math.PI / 2);
    fuselageGeo.scale(1.18, 0.58, 1.0);
    const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
    this.visualGroup.add(fuselage);

    // Sonde pitot / capteur laser avant en titane doré
    const probe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.075, 1.85, 10).rotateX(Math.PI / 2),
      goldMat
    );
    probe.position.set(0, -0.02, -9.85);
    this.visualGroup.add(probe);

    // === 2. BOUCLIER THERMIQUE VENTRAL EN TUILES CÉRAMIQUES ===
    const bellyGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 8.2),
        new THREE.Vector2(0.45, 6.8),
        new THREE.Vector2(1.12, 4.0),
        new THREE.Vector2(1.62, 0.5),
        new THREE.Vector2(1.76, -3.0),
        new THREE.Vector2(1.48, -5.2),
        new THREE.Vector2(0.0, -5.5),
      ],
      28
    );
    bellyGeo.rotateX(-Math.PI / 2);
    bellyGeo.scale(1.16, 0.34, 1.0);
    const belly = new THREE.Mesh(bellyGeo, thermalMat);
    belly.position.set(0, -0.34, 0);
    this.visualGroup.add(belly);

    // === 3. CHINES / CARÉNAGES LATERAUX (raccordement fluide vers les ailes) ===
    const chineGeo = new THREE.SphereGeometry(1.0, 20, 12);
    chineGeo.scale(0.85, 0.34, 4.6);
    [-1.45, 1.45].forEach((x) => {
      const chine = new THREE.Mesh(chineGeo, hullMat);
      chine.position.set(x, -0.05, 0.45);
      this.visualGroup.add(chine);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.07, 4.6),
        accentCyanMat
      );
      led.position.set(x + Math.sign(x) * 0.72, 0.15, 0.4);
      this.visualGroup.add(led);
    });

    // === 4. ARÊTE DORSALE, RÉSEAU CRYO & ANTENNE DORÉE ===
    const spineGeo = new THREE.BoxGeometry(0.95, 0.34, 5.6);
    const spine = new THREE.Mesh(spineGeo, darkAlloyMat);
    spine.position.set(0, 0.92, 1.9);
    this.visualGroup.add(spine);

    const foilStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.14, 4.6),
      goldMat
    );
    foilStrip.position.set(0, 1.12, 2.0);
    this.visualGroup.add(foilStrip);

    // Disque de communication haute-fréquence doré
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 18, 10, 0, Math.PI * 2, 0, 1.1),
      goldMat
    );
    dish.rotation.x = Math.PI * 0.58;
    dish.position.set(0, 1.32, 0.4);
    this.visualGroup.add(dish);

    // Mâts : l'antenne et le feu dorsal tiennent à la coque
    [[1.08, 1.27, 0.76], [0.85, 1.38, 4.9]].forEach(([bas, haut, z]) => {
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.08, haut - bas, 8),
        darkAlloyMat
      );
      mast.position.set(0, (bas + haut) / 2, z);
      this.visualGroup.add(mast);
    });

    // === 5. VERRIÈRE COCKPIT PANORAMIQUE & INTÉRIEUR ÉCLAIRÉ ===
    const tub = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.35, 2.6),
      darkAlloyMat
    );
    tub.position.set(0, 0.56, -2.55);
    this.visualGroup.add(tub);

    const hudGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.18, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x22ffe2 })
    );
    hudGlow.position.set(0, 0.84, -3.55);
    hudGlow.rotation.x = -0.35;
    this.visualGroup.add(hudGlow);

    const canopyGeo = new THREE.SphereGeometry(1.0, 28, 18);
    canopyGeo.scale(0.86, 0.56, 2.48);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.78, -2.25);
    this.visualGroup.add(canopy);

    // Arceaux profilés en titane sombre sur la verrière
    [-0.35, 0.35].forEach((offset) => {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.045, 8, 24, Math.PI),
        darkAlloyMat
      );
      arch.position.set(0, 0.76, -2.1 + offset * 2.2);
      arch.scale.set(1.08, 0.74, 1);
      this.visualGroup.add(arch);
    });

    // === 6. AILES DOUBLE-DELTA PROFILÉES (avec biseaux doux & léger dièdre) ===
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.8);
    wingShape.lineTo(1.8, -0.35);
    wingShape.lineTo(4.2, -1.9);
    wingShape.lineTo(8.1, -4.1);
    wingShape.lineTo(8.35, -5.0);
    wingShape.lineTo(6.9, -5.4);
    wingShape.lineTo(3.2, -5.2);
    wingShape.lineTo(0, -5.35);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.1,
      bevelSegments: 3,
    });
    // -PI/2 : le y du dessin part vers l'arrière (+Z), ailes en flèche
    wingGeo.rotateX(-Math.PI / 2);

    const rightWing = new THREE.Mesh(wingGeo, hullMat);
    rightWing.position.set(1.18, -0.1, -0.2);
    rightWing.rotation.z = 0.045; // dièdre élégant
    this.visualGroup.add(rightWing);

    const leftWing = new THREE.Mesh(wingGeo, hullMat);
    leftWing.scale.x = -1;
    leftWing.position.set(-1.18, -0.1, -0.2);
    leftWing.rotation.z = -0.045;
    this.visualGroup.add(leftWing);

    // Bandes dorées thermiques + bords d'attaque sombres
    [-1, 1].forEach((side) => {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.06, 1.45),
        goldMat
      );
      panel.position.set(side * 4.55, 0.29, 3.6);
      panel.rotation.y = side * -0.22;
      panel.rotation.z = side * 0.045;
      this.visualGroup.add(panel);

      // Winglets d'extrémité fins et aérodynamiques
      const tipShape = new THREE.Shape();
      tipShape.moveTo(0, 0);
      tipShape.lineTo(1.25, 1.45);
      tipShape.lineTo(0.2, 1.6);
      tipShape.lineTo(-0.55, 0.2);
      tipShape.closePath();
      const tipGeo = new THREE.ExtrudeGeometry(tipShape, {
        depth: 0.1,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.03,
      });
      tipGeo.rotateY(-Math.PI / 2);
      const tip = new THREE.Mesh(tipGeo, darkAlloyMat);
      tip.position.set(side * 9.33, 0.38, 4.35);
      tip.rotation.z = side * -0.28;
      this.visualGroup.add(tip);
    });

    // === 7. DOUBLE DÉRIVE EN V INCLINÉE À 32° ===
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(1.9, 2.35);
    tailShape.lineTo(0.55, 2.48);
    tailShape.lineTo(-1.35, 0.0);
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 2,
    });
    tailGeo.rotateY(-Math.PI / 2);

    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(tailGeo, hullMat);
      fin.position.set(side * 2.15, 0.48, 3.85);
      fin.rotation.z = side * -0.56;
      this.visualGroup.add(fin);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.16, 1.55),
        goldMat
      );
      cap.position.set(side * 3.43, 2.52, 5.07);
      cap.rotation.z = side * -0.56;
      this.visualGroup.add(cap);
    });

    // === 8. NACELLES MOTEURS CARÉNÉES + TUYÈRES À PÉTALES + PANACHES ===
    const nacelleProfile = [
      new THREE.Vector2(0.0, 3.2),
      new THREE.Vector2(0.66, 2.8),
      new THREE.Vector2(0.92, 1.2),
      new THREE.Vector2(0.96, -1.6),
      new THREE.Vector2(0.84, -2.9),
      new THREE.Vector2(0.68, -3.15),
    ];
    const nacelleGeo = new THREE.LatheGeometry(nacelleProfile, 28);
    nacelleGeo.rotateX(-Math.PI / 2);

    const outerPlumeGeo = new THREE.ConeGeometry(0.68, 5.8, 20, 1, true);
    outerPlumeGeo.rotateX(Math.PI / 2);
    outerPlumeGeo.translate(0, 0, 2.9);

    const midPlumeGeo = new THREE.ConeGeometry(0.46, 4.4, 16, 1, true);
    midPlumeGeo.rotateX(Math.PI / 2);
    midPlumeGeo.translate(0, 0, 2.2);

    const corePlumeGeo = new THREE.ConeGeometry(0.24, 2.8, 12, 1, true);
    corePlumeGeo.rotateX(Math.PI / 2);
    corePlumeGeo.translate(0, 0, 1.4);
    const engineHaloMap = this._createParticleTexture();

    const engines = [
      { pos: new THREE.Vector3(-2.15, -0.04, 5.75), scale: 1.0, hasPod: true },
      { pos: new THREE.Vector3(2.15, -0.04, 5.75), scale: 1.0, hasPod: true },
      { pos: new THREE.Vector3(0, 0.16, 5.95), scale: 0.78, hasPod: false },
    ];

    engines.forEach((cfg) => {
      if (cfg.hasPod) {
        const pod = new THREE.Mesh(nacelleGeo, darkAlloyMat);
        pod.position.set(cfg.pos.x, cfg.pos.y, 2.85);
        this.visualGroup.add(pod);

        // Collerette dorée d'entrée d'air avant
        const intakeRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.7, 0.06, 10, 24),
          goldMat
        );
        intakeRing.position.set(cfg.pos.x, cfg.pos.y, 0.25);
        this.visualGroup.add(intakeRing);
      }

      // Tuyère à 12 pétales articulés en alliage sombre
      const nozzleGroup = new THREE.Group();
      nozzleGroup.position.set(cfg.pos.x, cfg.pos.y, cfg.pos.z - 0.1);
      nozzleGroup.scale.setScalar(cfg.scale);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const petal = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.08, 0.95),
          darkAlloyMat
        );
        petal.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.12);
        petal.rotation.z = a + Math.PI / 2;
        petal.rotation.x = 0.12;
        nozzleGroup.add(petal);
      }
      this.visualGroup.add(nozzleGroup);

      // Anneau combustion lumineux interne
      const tRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.08, 10, 28),
        new THREE.MeshBasicMaterial({
          color: 0x00f0ff,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
        })
      );
      tRing.position.set(cfg.pos.x, cfg.pos.y, cfg.pos.z + 0.18);
      tRing.scale.setScalar(cfg.scale);
      tRing.userData.turbineRing = true;
      this.visualGroup.add(tRing);
      this.turbineRings.push(tRing);

      // Triple panache plasma volumétrique
      const outer = new THREE.Mesh(
        outerPlumeGeo,
        new THREE.MeshBasicMaterial({
          color: 0x00c8ff,
          transparent: true,
          opacity: 0.6,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      outer.position.copy(cfg.pos);
      outer.userData.plumePart = "outer";
      outer.userData.baseScale = cfg.scale;
      this.visualGroup.add(outer);

      const mid = new THREE.Mesh(
        midPlumeGeo,
        new THREE.MeshBasicMaterial({
          color: 0x67e8f9,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      mid.position.copy(cfg.pos);
      mid.userData.plumePart = "mid";
      mid.userData.baseScale = cfg.scale;
      this.visualGroup.add(mid);

      const core = new THREE.Mesh(
        corePlumeGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      core.position.copy(cfg.pos);
      core.userData.plumePart = "core";
      core.userData.baseScale = cfg.scale;
      this.visualGroup.add(core);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: engineHaloMap,
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.set(cfg.pos.x, cfg.pos.y, cfg.pos.z + 0.35);
      halo.scale.setScalar(3.2 * cfg.scale);
      halo.userData.engineHalo = true;
      halo.userData.baseScale = cfg.scale;
      this.visualGroup.add(halo);
      this.engineHalos.push(halo);

      this.thrusterPlumes.push({ outer, mid, core, baseScale: cfg.scale });
    });

    // === 9. FEUX DE NAVIGATION CLIGNOTANTS ===
    const addStrobe = (colorHex, pos) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      this.visualGroup.add(m);
      this.strobeMeshes.push({ mesh: m, baseColor: colorHex });
    };
    addStrobe(0xff2e55, [-9.45, 0.4, 4.45]);
    addStrobe(0x00ff9c, [9.45, 0.4, 4.45]);
    addStrobe(0xffffff, [0, 1.38, 4.9]);

    // Halos lumineux des feux de navigation (bloom cinématique)
    const haloMap = this._createParticleTexture();
    this.strobeMeshes.forEach(({ mesh, baseColor }) => {
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloMap,
          color: baseColor,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.scale.setScalar(1.5);
      halo.position.copy(mesh.position);
      this.visualGroup.add(halo);
      mesh.userData.halo = halo;
    });
    this.strobeMeshes.forEach(({ mesh }) => {
      const halo = mesh.userData.halo;
      if (halo) {
        halo.userData.strobeHalo = true;
        halo.userData.baseColor = halo.material.color.getHex();
      }
      delete mesh.userData.halo;
    });

    // === 9B. FINITIONS HAUTE PRÉCISION : LIVRÉE, RCS & BORDS D'ATTAQUE ===
    // Liseré cyan le long des bords d'attaque des ailes
    [-1, 1].forEach((side) => {
      const leading = new THREE.Mesh(
        new THREE.BoxGeometry(6.95, 0.055, 0.09),
        accentCyanMat
      );
      leading.position.set(side * 6.0, 0.36, 2.18);
      leading.rotation.y = side * -0.534;
      leading.rotation.z = side * 0.045;
      this.visualGroup.add(leading);

      const trailing = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.06, 0.1),
        accentGoldMat
      );
      trailing.position.set(side * 5.15, 0.32, 4.75);
      trailing.rotation.z = side * 0.045;
      this.visualGroup.add(trailing);

      // Panneaux de contrôle d'attitude (RCS) à l'avant du fuselage
      const rcs = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.2, 0.75),
        darkAlloyMat
      );
      rcs.position.set(side * 1.42, 0.12, -4.1);
      this.visualGroup.add(rcs);
    });

    // Anneau de verrouillage / garniture dorée autour de la verrière
    const canopyRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.055, 10, 32),
      goldMat
    );
    canopyRim.scale.set(0.92, 0.58, 1);
    canopyRim.rotation.x = Math.PI / 2;
    canopyRim.position.set(0, 0.66, -2.3);
    this.visualGroup.add(canopyRim);

    // === 10. CÔNE D'ONDE DE CHOC WARP ===
    const shieldGeo = new THREE.ConeGeometry(4.6, 19, 28, 1, true);
    shieldGeo.rotateX(Math.PI / 2);
    this.warpShield = new THREE.Mesh(
      shieldGeo,
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.warpShield.position.set(0, 0, -2.5);
    this.visualGroup.add(this.warpShield);

    // === 11. ÉCLAIRAGE STUDIO EMBARQUÉ (sublime les courbes même dans l'espace profond) ===
    const keyLight = new THREE.PointLight(0xffffff, 2.4, 65, 1.2);
    keyLight.position.set(8, 12, -10);
    this.group.add(keyLight);

    const rimLight = new THREE.PointLight(0x88d4ff, 2.2, 55, 1.2);
    rimLight.position.set(-10, 7, 12);
    this.group.add(rimLight);

    const engineGlowLight = new THREE.PointLight(0x00e5ff, 2.8, 34, 1.4);
    engineGlowLight.position.set(0, 0, 8.2);
    this.group.add(engineGlowLight);
    this.engineGlowLight = engineGlowLight;
  }

  _scaleExtrudedUVs() {
    const done = new Set();
    this.visualGroup.traverse((mesh) => {
      const geo = mesh.geometry;
      if (!geo || geo.type !== "ExtrudeGeometry" || done.has(geo)) return;
      done.add(geo);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.18, uv.getY(i) * 0.18);
    });
  }

  attachToScene(scene) {
    this._scaleExtrudedUVs();
    scene.add(this.group);

    for (let i = 0; i < this.trailCount; i++) {
      this.group.position.toArray(this.trailWorld, i * 3);
      this.trailAges[i] = 1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.trailPositions, 3)
    );
    geo.setAttribute("color", new THREE.BufferAttribute(this.trailColors, 3));

    const mat = new THREE.PointsMaterial({
      size: 2.6,
      map: this._createParticleTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.engineTrail = new THREE.Points(geo, mat);
    this.engineTrail.frustumCulled = false;
    scene.add(this.engineTrail);
  }

  setLaunchFlame(level, dt = 0.016) {
    this.clock += dt;
    this.launchFlameLevel = level;
    const fiery = level > 0.1;
    this._animateThrusters(Math.max(0.2, level), fiery);
  }

  _updateEngineTrail(dt) {
    if (!this.engineTrail) return;
    this.trailSpawnAccum += dt;
    const spawnInterval = this.isBoosting || this.isWarping ? 0.006 : 0.02;
    const active = this.speed > 20 || this.isWarping;

    while (active && this.trailSpawnAccum >= spawnInterval) {
      this.trailSpawnAccum -= spawnInterval;
      [-2.15, 2.15].forEach((offsetX) => {
        const idx = this.trailHead;
        this.trailHead = (this.trailHead + 1) % this.trailCount;

        this._nozzleWorld
          .set(
            offsetX + (Math.random() - 0.5) * 0.3,
            (Math.random() - 0.5) * 0.28,
            6.5
          )
          .applyQuaternion(this.group.quaternion)
          .add(this.group.position);

        this._nozzleWorld.toArray(this.trailWorld, idx * 3);
        this.trailAges[idx] = 0;
      });
    }

    const baseColor =
      this.isBoosting || this.isWarping
        ? new THREE.Color(0xffbe3b)
        : new THREE.Color(0x00e5ff);

    for (let i = 0; i < this.trailCount; i++) {
      this.trailAges[i] = Math.min(1, this.trailAges[i] + dt * 1.8);
      const life = 1 - this.trailAges[i];
      this.trailColors[i * 3] = baseColor.r * life;
      this.trailColors[i * 3 + 1] = baseColor.g * life;
      this.trailColors[i * 3 + 2] = baseColor.b * life;
    }

    // La carte graphique ne reçoit que l'écart au vaisseau, sinon la traînée tremble
    const { x, y, z } = this.group.position;
    this.engineTrail.position.copy(this.group.position);
    for (let i = 0; i < this.trailCount * 3; i += 3) {
      this.trailPositions[i] = this.trailWorld[i] - x;
      this.trailPositions[i + 1] = this.trailWorld[i + 1] - y;
      this.trailPositions[i + 2] = this.trailWorld[i + 2] - z;
    }
    this.engineTrail.geometry.attributes.position.needsUpdate = true;
    this.engineTrail.geometry.attributes.color.needsUpdate = true;
  }

  /** Déplace tout d'un bloc : la planète voisine emmène le vaisseau dans sa course. */
  carry(delta) {
    this.group.position.add(delta);
    this._camShipPos?.add(delta);
    for (let i = 0; i < this.trailCount * 3; i += 3) {
      this.trailWorld[i] += delta.x;
      this.trailWorld[i + 1] += delta.y;
      this.trailWorld[i + 2] += delta.z;
    }
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (
        e.target &&
        (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
      ) {
        return;
      }
      this.keys.add(e.code);
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  /**
   * Saut hyperespace. track : position d'arrivée recalculée en continu (les planètes bougent) ;
   * facing : objet que le vaisseau regarde en sortant du saut.
   */
  warpTo(targetPos, stopDistance = 400, onComplete = null, { track = null, facing = null } = {}) {
    const dir = new THREE.Vector3().subVectors(targetPos, this.group.position).normalize();
    if (dir.lengthSq() === 0) dir.set(0, 0, -1);

    this.course?.release();
    this.warpStartPos.copy(this.group.position);
    this.warpTarget = targetPos.clone().addScaledVector(dir, -stopDistance);
    this.warpTrack = track;
    this.warpFacing = facing || (() => targetPos);
    this.warpYaw = { from: this.yaw, turn: 0, pitch: this.pitch, toPitch: 0 };
    this.warpYaw.toPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.995, 0.995));
    const turn = Math.atan2(-dir.x, -dir.z) - this.yaw;
    this.warpYaw.turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // par le plus court

    const dist = this.warpStartPos.distanceTo(this.warpTarget);
    const tunnel = THREE.MathUtils.clamp(0.7 + 0.18 * Math.log10(1 + dist), 1.3, 2.5);
    this.warpDuration = WARP_CHARGE + tunnel + WARP_EXIT;
    this.warpJumpAt = WARP_CHARGE / this.warpDuration;
    this.warpExitAt = 1 - WARP_EXIT / this.warpDuration;
    this.warpCruise = dist / tunnel;
    this.warpProgress = 0;
    this.warpPhase = "charge";
    this.warpPhaseT = 0;
    this.velocity.set(0, 0, 0);
    this.isWarping = true;
    this.warpCallback = onComplete;
  }

  /** Un saut ne s'annule que pendant la charge : une fois parti, on va au bout. */
  cancelWarp() {
    if (this.isWarping && this.warpPhase === "charge") {
      this.isWarping = false;
      this.warpPhase = null;
      this.warpTarget = null;
      this.warpCallback = null;
    }
  }

  _updateWarp(dt) {
    this.warpProgress += dt / this.warpDuration;
    const p = Math.min(1, this.warpProgress);
    const previous = this.warpPhase;
    this.isBoosting = true;
    this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 6));

    if (p < this.warpJumpAt) {
      const k = (this.warpPhaseT = p / this.warpJumpAt);
      const turn = THREE.MathUtils.smoothstep(k, 0, 0.7);
      this.yaw = this.warpYaw.from + this.warpYaw.turn * turn;
      this.pitch = THREE.MathUtils.lerp(this.warpYaw.pitch, this.warpYaw.toPitch, turn);
      this.speed = Math.pow(k, 3) * 1500;
      this._animateThrusters(0.4 + k * k * 1.8, k > 0.45);
    } else {
      const exiting = p >= this.warpExitAt;
      this.warpPhase = exiting ? "exit" : "tunnel";
      this.warpPhaseT = exiting
        ? (p - this.warpExitAt) / (1 - this.warpExitAt)
        : (p - this.warpJumpAt) / (this.warpExitAt - this.warpJumpAt);

      // Le décor est masqué : on se place dans l'axe de l'objet, puis on freine jusqu'à lui
      if (this.warpTrack) this.warpTarget.copy(this.warpTrack());
      this.group.position.copy(this.warpTarget);
      this.lookAt(this.warpFacing());
      const reach = this.warpTarget.distanceTo(this.warpFacing());
      const room = reach < 320 ? reach * 4 : Math.min(reach * 0.8, 60000);
      const left = exiting ? Math.pow(1 - this.warpPhaseT, 3) : 1;
      this._forward.set(0, 0, -1).applyQuaternion(this.group.quaternion);
      this.group.position.addScaledVector(this._forward, -room * left);
      this.speed = exiting ? this.warpCruise * left : this.warpCruise;
      this._animateThrusters(exiting ? 0.3 + left * 1.7 : 2.0, !exiting || left > 0.2);
      if (previous === "charge") this.snapCamera = true;
    }
    this._updateEngineTrail(dt);
    this.updateTransform();

    if (p >= 1) {
      this.isWarping = false;
      this.warpPhase = null;
      this.isBoosting = false;
      this.speed = 0;
      this.velocity.set(0, 0, 0);
      const cb = this.warpCallback;
      this.warpTarget = null;
      this.warpCallback = null;
      if (cb) cb();
    }
  }

  lookAt(targetPos) {
    const dir = new THREE.Vector3()
      .subVectors(targetPos, this.group.position)
      .normalize();
    if (dir.lengthSq() === 0) return;

    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.995, 0.995));
    this.updateTransform();
  }

  /** Tourne vers la destination, puis garde le nez dessus. Renvoie le virage, pour l'inclinaison des ailes. */
  _holdCourse(dt) {
    const dir = this._forward.subVectors(this.course.aim, this.group.position).normalize();
    const yaw = Math.atan2(-dir.x, -dir.z) - this.yaw;
    const turn = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const tilt = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) - this.pitch;
    const step = (gap) => (Math.abs(gap) < 0.002 ? gap : gap * Math.min(1, dt * 3.5));
    this.yaw += step(turn);
    this.pitch += step(tilt);
    return THREE.MathUtils.clamp(turn * 1.5, -1, 1);
  }

  addLookDelta(dx, dy) {
    if (Math.abs(dx) + Math.abs(dy) > 2) this.course?.release();
    if (settings.invertY) dy = -dy;
    this.yaw -= dx * 0.004;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * 0.003,
      -MAX_PITCH,
      MAX_PITCH
    );
  }

  update(dt, controlsEnabled = true) {
    this.clock += dt;

    const strobeOn = Math.sin(this.clock * 7.5) > 0.72;
    this.strobeMeshes.forEach(({ mesh, baseColor }) => {
      mesh.material.color.setHex(strobeOn ? baseColor : 0x182230);
    });
    this.visualGroup.children.forEach((child) => {
      if (child.userData && child.userData.strobeHalo) {
        child.material.opacity = strobeOn ? 0.85 : 0.12;
        child.scale.setScalar(strobeOn ? 1.7 : 0.8);
      }
    });

    if (this.isWarping && this.warpTarget) {
      this.throttle = 0;
      this.isBraking = false;
      this._updateWarp(dt);
      return;
    }

    let throttleInput = 0;
    let turnInput = 0;
    let verticalInput = 0;
    let brake = false;
    let padPitch = 0;

    if (controlsEnabled) {
      if (this.keys.has("KeyW")) throttleInput += 1;
      if (this.keys.has("KeyS")) throttleInput -= 1;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) turnInput += 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) turnInput -= 1;
      if (this.keys.has("ArrowUp") || this.keys.has("KeyE") || this.keys.has("KeyR")) verticalInput += 1;
      if (this.keys.has("ArrowDown") || this.keys.has("KeyF") || this.keys.has("KeyC")) verticalInput -= 1;
      if (this.keys.has("Space")) brake = true;
      const pad = this.axes;
      if (pad.boost && !pad.throttle) throttleInput += 1; // à la manette, le turbo seul suffit
      throttleInput = THREE.MathUtils.clamp(throttleInput + pad.throttle, -1, 1);
      turnInput = THREE.MathUtils.clamp(turnInput + pad.turn, -1, 1);
      verticalInput = THREE.MathUtils.clamp(verticalInput + pad.lift, -1, 1);
      brake ||= pad.brake;
      padPitch = pad.pitch;
      this.isBoosting =
        (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || pad.boost) &&
        throttleInput > 0;
      if (turnInput || verticalInput || padPitch) this.course?.release();
      // Arrivé à destination : on y reste tant que l'accélérateur n'a pas été relâché
      if (!throttleInput) this.docked = false;
      if (this.docked) {
        throttleInput = 0;
        this.isBoosting = false;
      }
    } else {
      this.isBoosting = false;
    }

    this.throttle = throttleInput;
    this.isBraking = brake && this.speed > 40;

    this.yaw += turnInput * this.turnSpeed * dt;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + (verticalInput * 0.65 + padPitch) * this.pitchSpeed * dt,
      -MAX_PITCH,
      MAX_PITCH
    );
    if (this.course) turnInput = this._holdCourse(dt);
    this.climb = THREE.MathUtils.lerp(this.climb, verticalInput, Math.min(1, dt * 9));

    const guide = this.ringGuide;
    const hold = guide && !verticalInput && !padPitch && !this.isBoosting && !this.course ? guide.hold : 0;
    this._level(guide, hold, dt);

    const targetRoll = turnInput * 0.54;
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 6));

    this._euler.set(this.pitch, this.yaw, 0, "YXZ");
    this._quat.setFromEuler(this._euler);
    this._forward.set(0, 0, -1).applyQuaternion(this._quat);

    // Le turbo monte en régime tant qu'on le tient, et ralentit de lui-même à l'approche d'un astre
    this.boostCap = this.isBoosting
      ? Math.min(this.boostCap * Math.exp(this.boostRamp * dt), Math.max(this.boostMaxSpeed, this.gap * this.boostReach))
      : this.boostMaxSpeed;
    let maxSpeed = this.isBoosting ? this.boostCap : this.baseMaxSpeed;
    // Cap fixé : on ralentit tout seul en arrivant
    if (this.course) maxSpeed = Math.min(maxSpeed, Math.max(120, this.course.left * (this.isBoosting ? this.boostReach : 1.5)));
    if (guide) maxSpeed = Math.min(maxSpeed, guide.speed * (this.isBoosting ? 4 : 1));
    const accel = this.isBoosting ? this.boostCap * 4 : this.acceleration;

    if (throttleInput !== 0) {
      this.velocity.addScaledVector(this._forward, throttleInput * accel * dt);
    }

    const damping = brake ? 7.5 : this.drag;
    this.velocity.multiplyScalar(Math.max(0, 1 - damping * dt));

    const currentSpeed = this.velocity.length();
    if (currentSpeed > maxSpeed) {
      this.velocity.multiplyScalar(maxSpeed / currentSpeed);
    }

    if (verticalInput !== 0) {
      this.velocity.y += verticalInput * (this.isBoosting ? 900 : 320) * dt;
    }
    if (hold) {
      // On glisse dans l'épaisseur des anneaux au lieu d'en sortir au premier virage
      const wanted = THREE.MathUtils.clamp((1 - guide.height) * 0.9, -45, 45);
      this.velocity.addScaledVector(guide.normal, (wanted - this.velocity.dot(guide.normal)) * Math.min(1, dt * 4 * hold));
    }

    this.group.position.addScaledVector(this.velocity, dt);
    this.speed = this.velocity.length();

    const maxWorldRadius = 6e9;
    if (this.group.position.length() > maxWorldRadius) {
      this.group.position.setLength(maxWorldRadius);
    }

    const thrustLevel = brake
      ? 0.08
      : this.isBoosting
      ? 1.9
      : Math.max(0.24, Math.min(1.3, (this.speed / this.baseMaxSpeed) * 1.15));

    this._animateThrusters(thrustLevel, this.isBoosting);
    this._updateEngineTrail(dt);
    this.updateTransform();
  }

  _animateThrusters(level, fiery = false) {
    const flicker = 0.86 + Math.sin(this.clock * 60) * 0.14;
    const outerHex = fiery ? 0xff7b00 : 0x00c8ff;
    const midHex = fiery ? 0xffd166 : 0x67e8f9;

    this.thrusterPlumes.forEach(({ outer, mid, core, baseScale }) => {
      const len = baseScale * level * flicker;
      outer.scale.set(
        baseScale * (fiery ? 1.45 : 0.96),
        baseScale * (fiery ? 1.45 : 0.96),
        Math.max(0.14, len)
      );
      outer.material.color.setHex(outerHex);
      outer.material.opacity = Math.min(0.95, 0.25 + level * 0.42);

      mid.scale.set(
        baseScale * (fiery ? 1.25 : 0.9),
        baseScale * (fiery ? 1.25 : 0.9),
        Math.max(0.12, len * 0.95)
      );
      mid.material.color.setHex(midHex);

      core.scale.set(
        baseScale * (fiery ? 1.18 : 0.85),
        baseScale * (fiery ? 1.18 : 0.85),
        Math.max(0.1, len * 0.86)
      );
    });

    this.turbineRings.forEach((ring) => {
      ring.material.color.setHex(fiery ? 0xffbe3b : 0x00f0ff);
    });

    this.engineHalos.forEach((halo) => {
      const base = halo.userData.baseScale || 1;
      halo.material.color.setHex(fiery ? 0xffa62b : 0x00e5ff);
      halo.material.opacity = Math.min(0.55, 0.18 + level * 0.2);
      halo.scale.setScalar(base * (1.8 + level * (fiery ? 0.9 : 0.8)) * flicker);
    });

    if (this.engineGlowLight) {
      this.engineGlowLight.color.setHex(fiery ? 0xff9f1c : 0x00e5ff);
      this.engineGlowLight.intensity = 1.2 + level * 1.1;
    }

    if (this.warpShield) {
      const targetOp = this.isWarping ? 0 : this.isBoosting ? 0.12 : 0;
      this.warpShield.material.opacity = THREE.MathUtils.lerp(
        this.warpShield.material.opacity,
        targetOp,
        0.12
      );
      this.warpShield.material.color.setHex(
        this.isWarping ? 0xffd166 : 0x67e8f9
      );
      this.warpShield.rotation.z += 0.08;
    }
  }

  /** Dans les anneaux, le nez et les ailes s'alignent sur leur plan ; ailleurs, l'horizon habituel revient. */
  _level(guide, hold, dt) {
    let lean = 0;
    if (guide && guide.hold > 0) {
      const n = guide.normal;
      const inPlane = Math.atan((n.x * Math.sin(this.yaw) + n.z * Math.cos(this.yaw)) / n.y);
      this.pitch += (inPlane - this.pitch) * Math.min(1, dt * 2.5 * hold);
      this._euler.set(this.pitch, this.yaw, 0, "YXZ");
      this._quat.setFromEuler(this._euler);
      const right = this._nozzleWorld.set(1, 0, 0).applyQuaternion(this._quat).dot(n);
      const up = this._nozzleWorld.set(0, 1, 0).applyQuaternion(this._quat).dot(n);
      lean = Math.atan2(-right, up) * guide.hold;
    }
    this.lean += (lean - this.lean) * Math.min(1, dt * 3);
    if (!lean && Math.abs(this.lean) < 1e-4) this.lean = 0;
  }

  updateTransform() {
    this._euler.set(this.pitch, this.yaw, this.lean, "YXZ");
    this.group.quaternion.setFromEuler(this._euler);
    this.visualGroup.rotation.z = this.roll;
    this.visualGroup.rotation.x = this.climb * 0.2; // le nez se lève ou plonge
    this.visualGroup.position.y = Math.sin(this.clock * 2.1) * 0.12;
  }

  updateChaseCamera(camera, dt) {
    const phase = this.isWarping ? this.warpPhase : null;
    const k = this.warpPhaseT;
    const boostPull = phase === "charge" ? -6 * k * k : phase === "tunnel" ? -4 : this.isBoosting ? 12 : 0;
    this._camOffset
      // À bord : l'œil est juste devant le nez, sans retard sur le vaisseau
      // En montant, le vaisseau s'élève dans l'image ; en descendant, il s'y enfonce
      .set(0, this.cockpitView ? 1.6 : 10.5 - this.climb * 4.5, this.cockpitView ? -3.5 : 36 + boostPull)
      .applyQuaternion(this.group.quaternion);
    const desiredPos = this._camOffset.add(this.group.position);

    // La caméra suit le vaisseau d'un bloc : aux vitesses réelles, elle ne le rattraperait jamais
    if (!this._camShipPos) this._camShipPos = this.group.position.clone();
    camera.position.add(this.group.position).sub(this._camShipPos);
    this._camShipPos.copy(this.group.position);
    const smooth = this.snapCamera || this.cockpitView ? 1 : 1 - Math.exp(-dt * 8.0);
    this.snapCamera = false;
    camera.position.lerp(desiredPos, smooth);

    this._camLookAt.set(0, this.cockpitView ? 1.6 : 1.0, -20).applyQuaternion(this.group.quaternion);
    this._camLookAt.add(this.group.position);
    camera.up.set(0, 1, 0);
    if (this.lean) camera.up.applyQuaternion(this.group.quaternion);
    camera.lookAt(this._camLookAt);
    camera.up.set(0, 1, 0);

    // Tremblement : monte pendant la charge, continue dans le tunnel
    const shake = phase === "charge" ? k * k * k * 0.004 : phase === "tunnel" ? 0.0025 : 0;
    if (shake) {
      camera.rotateX(Math.sin(this.clock * 71) * shake);
      camera.rotateY(Math.sin(this.clock * 57 + 1) * shake);
    }

    // Le champ se resserre pendant la charge, puis s'ouvre d'un coup au saut
    const targetFov = (this.cockpitView ? 14 : 0) + (
      phase === "charge" ? 48 - 9 * k : phase === "tunnel" ? 74 : phase === "exit" ? 48 : this.isBoosting ? 62 : 48);
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(
        camera.fov,
        targetFov,
        Math.min(1, dt * (phase === "tunnel" ? 9 : 5))
      );
      camera.updateProjectionMatrix();
    }
  }

  getFormattedSpeed() {
    if (this.isWarping) return `WARP · ${this.warpText}`;
    return this.speed < 1 ? "0 km/s" : formatVitesse(this.speed * this.kmPerUnit);
  }
}
