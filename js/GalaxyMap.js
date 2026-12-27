import * as THREE from "three";
import { t } from "./i18n.js";

// Quadrillage, régions et routes de la galaxie, redessinés à notre façon.
// Repère : colonne L et ligne 10 à l'origine, une case = une unité (comme les planètes).
const point = (grid, y = -0.08) => {
  const [c, r] = grid.split("-");
  return new THREE.Vector3(c.charCodeAt(0) - 76, y, Number(r) - 10);
};

// Régions : des cercles approchés autour du Noyau (les vraies frontières sont irrégulières)
const CENTER = new THREE.Vector3(-0.8, -0.1, -0.3);
const REGIONS = [
  [1.1, t("Noyau profond", "Deep Core")],
  [2.5, t("Mondes du Noyau", "Core Worlds")],
  [3.3, t("Colonies", "Colonies")],
  [4.1, t("Bordure intérieure", "Inner Rim")],
  [5.1, t("Région d'expansion", "Expansion Region")],
  [7.2, t("Bordure médiane", "Mid Rim")],
  [10.4, t("Bordure extérieure", "Outer Rim")],
];

// Routes hyperspatiales : quelques étapes par leur case, tracé schématique
const ROUTES = [
  ["Corellian Run", 0xffd166, ["L-9", "M-11", "M-12", "N-13", "O-14", "P-15", "Q-16", "R-17"]],
  ["Perlemian Trade Route", 0x6ee7ff, ["L-9", "N-8", "Q-8", "S-5"]],
  ["Hydian Way", 0xff7aa8, ["S-3", "Q-4", "O-6", "M-8", "L-9", "M-11", "N-13", "N-16", "M-18", "K-20"]],
  ["Corellian Trade Spine", 0x8dff9a, ["M-11", "M-13", "M-14", "L-15", "K-18"]],
];

function text(value, color, height) {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d");
  const font = "600 40px Inter, sans-serif";
  g.font = font;
  canvas.width = Math.ceil(g.measureText(value).width) + 16;
  canvas.height = 56;
  g.font = font;
  g.textBaseline = "middle";
  g.shadowColor = "#000";
  g.shadowBlur = 8;
  g.fillStyle = color;
  g.fillText(value, 8, 28);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  return sprite;
}

export function galaxyMap(scale = 1) {
  const map = new THREE.Group();
  const faded = []; // [matériau, opacité de base]
  const add = (object, opacity) => {
    object.material.transparent = true;
    object.material.depthWrite = false;
    faded.push([object.material, opacity]);
    map.add(object);
    return object;
  };
  const line = (points, color, opacity) =>
    add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color })), opacity);

  // Quadrillage : colonnes C à U, lignes 1 à 21
  const squares = [];
  for (let x = -9.5; x <= 9.5; x++) squares.push(x, -0.12, -9.5, x, -0.12, 11.5);
  for (let z = -9.5; z <= 11.5; z++) squares.push(-9.5, -0.12, z, 9.5, -0.12, z);
  const grid = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(squares, 3));
  add(new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: 0x3d7ab8 })), 0.22);
  for (let x = -9; x <= 9; x++) add(text(String.fromCharCode(76 + x), "#7fb6e8", 0.5 * scale), 0.9).position.set(x, -0.1, -10);
  for (let z = -9; z <= 11; z++) add(text(String(z + 10), "#7fb6e8", 0.5 * scale), 0.9).position.set(-10.1, -0.1, z);

  // Régions : arcs laissés ouverts à l'ouest, côté des Régions inconnues
  REGIONS.forEach(([radius, label], i) => {
    const open = radius > 4.5 ? 0.62 : 1;
    const arc = [];
    for (let k = 0; k <= 128; k++) {
      const a = (k / 128 - 0.5) * Math.PI * 2 * open;
      arc.push(new THREE.Vector3(CENTER.x + radius * Math.cos(a), CENTER.y, CENTER.z + radius * Math.sin(a)));
    }
    line(arc, 0xb9a6ff, 0.45);
    // Les noms s'alignent vers le sud, un par arc
    if (i > 1) add(text(label, "#cdbfff", 0.42 * scale), 0.95).position.set(CENTER.x + radius * Math.cos(1.75), 0.05, CENTER.z + radius * Math.sin(1.75));
  });
  add(text(t("Régions inconnues", "Unknown Regions"), "#cdbfff", 0.5 * scale), 0.95).position.set(-7, 0.05, -0.5);

  ROUTES.forEach(([label, color, stops], i) => {
    const curve = new THREE.CatmullRomCurve3(stops.map((s) => point(s)), false, "centripetal");
    line(curve.getPoints(160), color, 0.85);
    const at = curve.getPoint([0.72, 0.7, 0.14, 0.88][i]);
    add(text(label, "#" + new THREE.Color(color).getHexString(), 0.4 * scale), 1).position.set(at.x, 0.12, at.z);
  });

  // De près, la carte s'efface pour laisser la place à la planète
  map.userData.fade = (distance) => {
    const k = THREE.MathUtils.clamp((distance - 1.5) / 7, 0.15, 1);
    faded.forEach(([material, opacity]) => { material.opacity = opacity * k; });
  };
  return map;
}
