/**
 * Décor du décollage : horizon de bocage, arbres, haies, herbe, maisons à
 * colombages, pas de tir et portique. Tout est dessiné ici (repli) puis remplacé
 * par les textures de img/gen/ quand elles existent.
 */
import * as THREE from "three";
import { upgrade } from "./TextureLibrary.js";

const { smoothstep } = THREE.MathUtils;

// Hasard reproductible : le paysage est le même à chaque visite
let seed = 61;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a, b) => a + rnd() * (b - a);

function canvasTexture(w, h, draw, { repeat } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

/** Des milliers de petites feuilles, plus claires du côté du soleil (en haut à droite). */
function foliage(ctx, cx, cy, rx, ry, count, hue, leaf) {
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd());
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    const light = 17 + (dx - dy) * 11 + between(-6, 9);
    ctx.fillStyle = `hsl(${hue + between(-9, 9)}, ${between(38, 56)}%, ${light}%)`;
    ctx.beginPath();
    ctx.ellipse(cx + dx * rx, cy + dy * ry, leaf * between(0.7, 1.5), leaf * between(0.4, 0.9), rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Atlas de 4 cases : chêne, pommier, peuplier, buisson de haie. */
function treeAtlas() {
  return canvasTexture(2048, 512, (ctx) => {
    const trunk = (x, top, w) => {
      ctx.fillStyle = "#43311f";
      ctx.beginPath();
      ctx.moveTo(x - w, 512);
      ctx.lineTo(x - w * 0.45, top);
      ctx.lineTo(x + w * 0.45, top);
      ctx.lineTo(x + w, 512);
      ctx.fill();
    };
    trunk(256, 250, 24);
    [[256, 190, 170, 150], [160, 260, 120, 100], [355, 255, 125, 105], [260, 290, 150, 90]]
      .forEach(([x, y, rx, ry]) => foliage(ctx, x, y, rx, ry, 1500, 96, 9));
    trunk(768, 320, 20);
    foliage(ctx, 768, 280, 210, 140, 3600, 88, 9);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rnd() > 0.4 ? "#c8402c" : "#e0b13a";
      ctx.beginPath();
      ctx.arc(768 + between(-170, 170), 280 + between(-100, 100), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    trunk(1280, 380, 15);
    foliage(ctx, 1280, 240, 78, 228, 3400, 104, 8);
    [[1700, 420, 130, 88], [1840, 400, 140, 108], [1940, 430, 100, 80], [1790, 455, 210, 57]]
      .forEach(([x, y, rx, ry]) => foliage(ctx, x, y, rx, ry, 1100, 100, 9));
  });
}

/** Deux plans croisés, pied à l'origine, affichant une case de l'atlas. */
function crossGeometry(cell) {
  const positions = [];
  const uvs = [];
  const index = [];
  [0, Math.PI / 2].forEach((angle, k) => {
    const x = Math.cos(angle) * 0.5;
    const z = Math.sin(angle) * 0.5;
    positions.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z);
    const u0 = cell / 4 + 0.002;
    const u1 = (cell + 1) / 4 - 0.002;
    uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
    const b = k * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

function instanced(scene, geo, mat, items) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((it, i) => {
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.y = rnd() * Math.PI;
    dummy.scale.set(it.w, it.h, it.w);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHSL(between(0.09, 0.2), 0.4, between(0.82, 0.98)));
  });
  scene.add(mesh);
  return mesh;
}

export function buildVegetation(scene, height, cathedral) {
  seed = 61;
  const free = (x, z) =>
    z > -720 &&
    !(Math.abs(x) < 14 && z > 0) &&
    Math.hypot(x - cathedral.x, z - cathedral.z) > 105;
  const items = [[], [], [], []];
  const add = (cell, x, z, w, h) => free(x, z) && items[cell].push({ x, z, y: height(x, z) - 0.4, w, h });

  // Vergers et arbres isolés
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const r = between(92, 640);
    const cell = rnd() < 0.5 ? 0 : rnd() < 0.6 ? 1 : 2;
    const h = cell === 2 ? between(14, 22) : cell === 1 ? between(6, 8.5) : between(9, 15);
    add(cell, Math.cos(a) * r, Math.sin(a) * r, cell === 2 ? h : h * 1.05, h);
  }
  // Le bocage : des haies qui découpent les parcelles
  for (let i = 0; i < 95; i++) {
    const a = rnd() * Math.PI * 2;
    const r = between(85, 700);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const dir = rnd() < 0.5 ? 0.35 : 0.35 + Math.PI / 2;
    for (let d = -45; d < 45; d += 5) {
      const px = x + Math.cos(dir) * d;
      const pz = z + Math.sin(dir) * d;
      if (Math.hypot(px, pz) < 72) continue;
      add(3, px, pz, between(7.5, 10), between(4, 6));
      if (rnd() < 0.07) add(0, px, pz, 10, between(9, 13));
    }
  }

  const map = treeAtlas();
  const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  items.forEach((list, cell) => instanced(scene, crossGeometry(cell), mat, list));
  upgrade(mat, "map", "trees-atlas");

  // Touffes d'herbe et pâquerettes autour du pas de tir
  const tuft = canvasTexture(256, 128, (ctx) => {
    for (let i = 0; i < 230; i++) {
      const x = between(20, 236);
      ctx.strokeStyle = `hsl(${between(78, 100)}, 45%, ${between(20, 42)}%)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.quadraticCurveTo(x + between(-12, 12), 85, x + between(-30, 30), between(35, 100));
      ctx.stroke();
    }
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = rnd() > 0.4 ? "#f4f1e4" : "#f0cd42";
      ctx.beginPath();
      ctx.arc(between(30, 226), between(45, 95), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const blades = [];
  for (let i = 0; i < 3600; i++) {
    const a = rnd() * Math.PI * 2;
    const r = between(33, 130);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (free(x, z)) blades.push({ x, z, y: height(x, z) - 0.1, w: between(2.2, 4), h: between(0.7, 1.5) });
  }
  const geo = crossGeometry(0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 4);
  instanced(scene, geo, new THREE.MeshBasicMaterial({ map: tuft, alphaTest: 0.4, side: THREE.DoubleSide }), blades)
    .userData.noShadow = true;
}

/** Collines, haies et clochers au loin ; la mer reste dégagée au nord. */
export function buildHorizon(scene) {
  seed = 14;
  const map = canvasTexture(4096, 512, (ctx, w, h) => {
    const ridge = (base, amp, color, trees, size) => {
      const phase = rnd() * 9;
      const yAt = (x) => base - amp * (0.6 * Math.sin((x / w) * Math.PI * 14 + phase) + 0.4 * Math.sin((x / w) * Math.PI * 34 + phase * 2));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, yAt(x));
      ctx.lineTo(w, h);
      ctx.fill();
      for (let i = 0; i < trees; i++) {
        const x = rnd() * w;
        ctx.beginPath();
        ctx.ellipse(x, yAt(x) + between(-1, 6), size * between(0.6, 2), size * between(0.5, 1.1), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    ridge(350, 40, "#8ea6b4", 500, 6);
    ridge(395, 26, "#6d8a7c", 700, 7);
    ctx.fillStyle = "#62796f";
    [520, 1500, 3350].forEach((x) => {
      ctx.fillRect(x, 340, 12, 60);
      ctx.beginPath();
      ctx.moveTo(x - 3, 342);
      ctx.lineTo(x + 6, 290);
      ctx.lineTo(x + 15, 342);
      ctx.fill();
    });
    ridge(440, 20, "#4f6c49", 900, 8);
  });
  // Un arc ouvert au nord (la Manche), aux extrémités fondues
  const geo = new THREE.CylinderGeometry(1350, 1350, 178, 120, 1, true, Math.PI + 0.5, Math.PI * 2 - 1);
  const uv = geo.attributes.uv;
  const rgba = new Float32Array(uv.count * 4).fill(1);
  for (let i = 0; i < uv.count; i++) {
    rgba[i * 4 + 3] = smoothstep(Math.min(uv.getX(i), 1 - uv.getX(i)), 0, 0.07);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
  const options = { repeat: [5, 1] };
  map.wrapS = THREE.MirroredRepeatWrapping; // raccord invisible d'une copie à l'autre
  map.repeat.set(...options.repeat);
  const mat = new THREE.MeshBasicMaterial({
    map, vertexColors: true, transparent: true, side: THREE.BackSide,
    depthWrite: false, fog: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 44;
  mesh.renderOrder = -1;
  mesh.userData.noShadow = true;
  scene.add(mesh);
  upgrade(mat, "map", "horizon", options, (tex) => {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping; // sinon le pré du bas déborde en haut
  });
  return mesh;
}

let houseKit = null;
function houseMaterials() {
  const facade = canvasTexture(512, 384, (ctx, w, h) => {
    ctx.fillStyle = "#e9dfc6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#4a3220";
    ctx.lineWidth = 16;
    [8, 186, h - 8].forEach((y) => ctx.strokeRect(0, y, w, 1));
    for (let x = 8; x < w; x += 82) ctx.strokeRect(x, 0, 1, h);
    ctx.lineWidth = 10;
    [90, 336].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 186);
      ctx.lineTo(x + 82, 8);
      ctx.stroke();
    });
    const windowAt = (x, y) => {
      ctx.fillStyle = "#6d3b2a";
      ctx.fillRect(x - 6, y - 6, 70, 92);
      ctx.fillStyle = "#23394d";
      ctx.fillRect(x, y, 58, 80);
      ctx.fillStyle = "#e8e0d0";
      ctx.fillRect(x + 27, y, 5, 80);
      ctx.fillRect(x, y + 38, 58, 5);
    };
    [100, 346].forEach((x) => windowAt(x, 55));
    [60, 390].forEach((x) => windowAt(x, 240));
    ctx.fillStyle = "#5b2f22";
    ctx.fillRect(224, 236, 66, 148);
  });
  const slate = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#2b323d";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 20) {
      for (let x = (y / 20) % 2 ? -12 : 0; x < 256; x += 24) {
        ctx.fillStyle = `hsl(215, ${between(10, 18)}%, ${between(24, 36)}%)`;
        ctx.fillRect(x + 1, y + 1, 22, 18);
      }
    }
  }, { repeat: [0.2, 0.2] });
  const wall = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ map: slate, roughness: 0.75 });
  const brick = new THREE.MeshStandardMaterial({ color: 0x8c4a36, roughness: 0.9 });
  upgrade(wall, "map", "colombage");
  return { wall, roof, brick };
}

export function buildHouse(w, h, d) {
  h = Math.max(h, w * 0.95); // deux étages : la façade n'est pas écrasée
  houseKit ||= houseMaterials();
  const { wall, roof, brick } = houseKit;
  const house = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
  body.position.y = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - 0.5, 0);
  shape.lineTo(0, w * 0.52);
  shape.lineTo(w / 2 + 0.5, 0);
  const top = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: d + 0.8, bevelEnabled: false }), roof);
  top.position.set(0, h, -d / 2 - 0.4);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.9), brick);
  chimney.position.set(w * 0.24, h + w * 0.42, d * 0.25);
  house.add(body, top, chimney);
  return house;
}

export function buildPad(scene) {
  seed = 7;
  const group = new THREE.Group();
  const concrete = canvasTexture(1024, 1024, (ctx, s) => {
    ctx.fillStyle = "#8b8a84";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)";
      ctx.fillRect(rnd() * s, rnd() * s, between(2, 9), between(2, 9));
    }
    ctx.strokeStyle = "rgba(40,40,38,0.35)";
    ctx.lineWidth = 3;
    for (let p = 0; p <= s; p += 128) {
      ctx.strokeRect(p, -4, 1, s + 8);
      ctx.strokeRect(-4, p, s + 8, 1);
    }
    const scorch = ctx.createRadialGradient(512, 512, 20, 512, 512, 250);
    scorch.addColorStop(0, "rgba(18,14,10,0.85)");
    scorch.addColorStop(1, "rgba(18,14,10,0)");
    ctx.fillStyle = scorch;
    ctx.fillRect(0, 0, s, s);
    [[270, 22, "#d59a2b"], [138, 8, "#cfd6da"], [470, 10, "#cfd6da"]].forEach(([r, width, color]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(512, 512, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  });
  const side = new THREE.MeshStandardMaterial({ color: 0x77766f, roughness: 0.95 });
  const top = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.92 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(29, 32, 3.2, 64), [side, top, side]);
  pad.position.y = 1.1;
  group.add(pad);
  upgrade(top, "map", "pad-concrete");

  const asphalt = canvasTexture(128, 512, (ctx, w, h) => {
    ctx.fillStyle = "#4a4a48";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.12)";
      ctx.fillRect(rnd() * w, rnd() * h, 3, 3);
    }
    ctx.fillStyle = "#d8d5c8";
    ctx.fillRect(62, 0, 4, 250);
    ctx.fillRect(4, 0, 3, h);
    ctx.fillRect(121, 0, 3, h);
  }, { repeat: [1, 14] });
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 520).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 })
  );
  road.position.set(0, 0.35, 289);
  group.add(road);

  // Balises basses au bord de la plateforme
  const glow = canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(255,240,200,1)");
    g.addColorStop(1, "rgba(255,200,110,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const lampMat = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lamp = new THREE.Sprite(lampMat);
    lamp.position.set(Math.cos(a) * 27.8, 3.2, Math.sin(a) * 27.8);
    lamp.scale.setScalar(0.7);
    group.add(lamp);
  }
  scene.add(group);
}

/** Portique en treillis, derrière la fusée : il ne masque ni elle ni la cathédrale. */
export function buildGantry(scene) {
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9402f, metalness: 0.45, roughness: 0.5 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.5, roughness: 0.45 });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const beam = (parent, a, b, thick, mat) => {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const m = new THREE.Mesh(unit, mat);
    m.scale.set(thick, from.distanceTo(to), thick);
    m.position.addVectors(from, to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(up, to.sub(from).normalize());
    parent.add(m);
  };

  const tower = new THREE.Group();
  tower.position.set(14, 2.6, -18);
  const corners = [[-2, -2], [2, -2], [2, 2], [-2, 2]];
  for (let level = 0; level < 7; level++) {
    const y = level * 4;
    const mat = level % 2 ? grey : steel;
    corners.forEach(([x, z], i) => {
      const [nx, nz] = corners[(i + 1) % 4];
      beam(tower, [x, y, z], [x, y + 4, z], 0.42, mat);
      beam(tower, [x, y, z], [nx, y + 4, nz], 0.16, mat);
      beam(tower, [nx, y, nz], [x, y + 4, z], 0.16, mat);
      beam(tower, [x, y + 4, z], [nx, y + 4, nz], 0.24, mat);
    });
  }
  beam(tower, [0, 28, 0], [0, 35, 0], 0.18, grey);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff3b5c }));
  beacon.position.y = 35.2;
  tower.add(beacon);
  scene.add(tower);

  // Bras d'alimentation : il pivote à l'allumage
  const arm = new THREE.Group();
  arm.position.set(14, 20.6, -18);
  const length = Math.hypot(14, 18) - 6;
  for (let x = 0; x < length; x += 3) {
    const end = Math.min(length, x + 3);
    [-0.6, 0.6].forEach((z) => {
      beam(arm, [x, 0, z], [end, 0, z], 0.22, grey);
      beam(arm, [x, 1.4, z], [end, 1.4, z], 0.22, grey);
      beam(arm, [x, 0, z], [end, 1.4, z], 0.12, grey);
    });
    beam(arm, [end, 0, -0.6], [end, 0, 0.6], 0.15, grey);
  }
  const rest = Math.atan2(-18, -14) * -1;
  arm.rotation.y = rest;
  scene.add(arm);
  return { swing: (t) => (arm.rotation.y = rest + smoothstep(t, 0.0, 0.12) * 1.9) };
}

/** Ombres portées du soleil du matin (sur ordinateur seulement). */
export function setupShadows(scene, sun) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 10, far: 700 });
  scene.traverse((o) => {
    if (!o.isMesh || o.userData.noShadow || o.material.isShaderMaterial || o.material.transparent) return;
    o.receiveShadow = true;
    o.castShadow = true;
  });
}
