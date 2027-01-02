/**
 * Les robots posés sur Mars, à leur vrai site et à leur vraie taille. On leur fait coucou, ils répondent.
 * Modèles simplifiés, construits en code. Records de Curiosity et Perseverance : NASA, décembre 2026.
 */
import * as THREE from "three";
import { t } from "./i18n.js";

/** `plein` : hauteur à regarder ; `recul` : distance de la caméra, en mètres. */
export const ROBOTS = [
  {
    id: "curiosity", nom: "Curiosity", lat: -4.59, lon: 137.44, lieu: t("Cratère Gale", "Gale Crater"), forme: "grand", plein: 1.5, recul: 6.2,
    etat: t("En activité depuis août 2012", "Active since August 2012"),
    fait: t("Depuis le 23 décembre 2026, c'est l'engin qui a fonctionné le plus longtemps à la surface d'une autre planète. Il grimpe le mont Sharp, juste derrière.", "Since 23 December 2026 it has been the longest-running machine on the surface of another planet. It is climbing Mount Sharp, right behind it."),
    mots: [t("Bip ! De la visite ! Plus de 14 ans que je grimpe, et personne n'avait encore fait coucou.", "Beep! Visitors! I've been climbing for over 14 years and nobody ever waved."), t("Vous n'auriez pas une roue de secours ? Les miennes ont connu des jours meilleurs.", "You wouldn't have a spare wheel, would you? Mine have seen better days.")],
  },
  {
    id: "perseverance", nom: "Perseverance", lat: 18.44, lon: 77.45, lieu: t("Cratère Jezero", "Jezero Crater"), forme: "grand", plein: 1.5, recul: 6.2,
    etat: t("En activité depuis février 2021", "Active since February 2021"),
    fait: t("Il détient le record de distance sur un autre monde : 45,22 km, franchis le 11 octobre 2026. Il prélève des roches là où se jetait une rivière.", "It holds the distance record on another world: 45.22 km, passed on 11 October 2026. It collects rocks where a river once flowed."),
    mots: [t("Coucou ! Ne marchez pas sur mes cailloux, ils sont classés.", "Hello! Please don't step on my rocks, they're sorted."), t("45 kilomètres au compteur, et toujours pas une station-service.", "45 kilometres on the clock and still no petrol station.")],
  },
  {
    id: "opportunity", nom: "Opportunity", lat: -1.95, lon: 354.47, lieu: "Meridiani Planum", forme: "moyen", plein: 1.1, recul: 4.4, dort: true,
    etat: t("2004 – 2018, prévu pour 90 jours", "2004 – 2018, built to last 90 days"),
    fait: t("Il a roulé plus de 45 km en 14 ans. Une tempête de poussière a recouvert ses panneaux solaires en juin 2018 ; il n'a plus jamais répondu.", "It drove more than 45 km in 14 years. In June 2018 a dust storm covered its solar panels, and it never answered again."),
    mots: [t("… Zzz… Oh ! Votre souffle a nettoyé mes panneaux. Merci, l'ami.", "… Zzz… Oh! Your engines just cleaned my panels. Thank you, friend."), t("On m'avait donné 90 jours. J'ai un peu dépassé.", "They gave me 90 days. I ran a little over.")],
  },
  {
    id: "spirit", nom: "Spirit", lat: -14.57, lon: 175.47, lieu: t("Cratère Gusev", "Gusev Crater"), forme: "moyen", plein: 1.1, recul: 4.4, dort: true,
    etat: t("2004 – 2010", "2004 – 2010"),
    fait: t("Jumeau d'Opportunity. Une roue bloquée a creusé le sol derrière lui et mis au jour de la silice blanche, trace d'anciennes sources chaudes. Il s'est ensablé en 2009.", "Opportunity's twin. A jammed wheel dug into the ground and uncovered white silica, a trace of ancient hot springs. It got stuck in sand in 2009."),
    mots: [t("Doucement avec les gaz ! Je suis déjà assez ensablé comme ça.", "Easy on the thrusters! I'm buried enough as it is."), t("Dites bonjour à mon jumeau, de l'autre côté de la planète.", "Say hi to my twin, on the other side of the planet.")],
  },
  {
    id: "sojourner", nom: "Sojourner", lat: 19.1, lon: 326.75, lieu: "Ares Vallis", forme: "petit", plein: 0.45, recul: 2.3, dort: true,
    etat: t("Été 1997", "Summer 1997"),
    fait: t("Le tout premier véhicule à rouler sur Mars : 65 cm de long, à peine plus grand qu'un four à micro-ondes. Il est arrivé emballé dans des airbags.", "The very first vehicle to drive on Mars: 65 cm long, barely bigger than a microwave oven. It arrived wrapped in airbags."),
    mots: [t("Petit, mais premier ! Les autres, c'est mes petits frères. Enfin, mes grands petits frères.", "Small, but first! The others are my little brothers. Well, my big little brothers."), t("Attention où vous vous posez, je suis tout en bas !", "Mind where you land, I'm way down here!")],
  },
  {
    id: "insight", nom: "InSight", lat: 4.5, lon: 135.62, lieu: "Elysium Planitia", forme: "fixe", plein: 0.9, recul: 4.8, dort: true,
    etat: t("2018 – 2022", "2018 – 2022"),
    fait: t("Il ne roulait pas, il écoutait. Son sismomètre, construit en France, a enregistré plus de 1 300 séismes martiens.", "It didn't drive, it listened. Its seismometer, built in France, recorded more than 1,300 marsquakes."),
    mots: [t("Chut… Ah non, ce n'était pas un séisme. C'était vous.", "Shh… Oh, that wasn't a quake. That was you."), t("J'ai senti votre arrivée à trois cents kilomètres !", "I felt you coming from three hundred kilometres away!")],
  },
  {
    id: "zhurong", nom: "Zhurong", lat: 25.07, lon: 109.93, lieu: "Utopia Planitia", forme: "papillon", plein: 1.1, recul: 4.6, dort: true,
    etat: t("2021 – 2022", "2021 – 2022"),
    fait: t("Le premier rover chinois sur Mars, du nom d'un dieu du feu. Il s'est mis en sommeil pour l'hiver en mai 2022 et ne s'est pas réveillé.", "China's first Mars rover, named after a god of fire. It went to sleep for the winter in May 2022 and did not wake up."),
    mots: [t("Nǐ hǎo ! C'est déjà le printemps ?", "Nǐ hǎo! Is it spring already?"), t("Mes ailes sont des panneaux solaires. Les vôtres font plus de bruit.", "My wings are solar panels. Yours are louder.")],
  },
];

const mat = (color, roughness = 0.6, metalness = 0.1, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });

// Tôle peinte : joints de panneaux, vis, et la poussière qui remonte par le bas
let tole = null;
function peinture() {
  if (tole) return tole;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(150,95,60,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 256, 256 * Math.random() ** 0.5, 4 + Math.random() * 34, 2 + Math.random() * 8);
  }
  const bas = g.createLinearGradient(0, 90, 0, 256);
  bas.addColorStop(0, "rgba(160,92,55,0)");
  bas.addColorStop(1, "rgba(160,92,55,.55)");
  g.fillStyle = bas;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(40,30,28,.6)";
  g.lineWidth = 2;
  [[0, 0, 110, 120], [110, 0, 146, 70], [110, 70, 80, 186], [190, 70, 66, 100], [0, 120, 110, 136]].forEach(([x, y, w, h]) => {
    g.strokeRect(x, y, w, h);
    g.fillStyle = "rgba(50,40,36,.7)";
    [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]].forEach(([p, q]) => g.fillRect(x + p - 1.5, y + q - 1.5, 3, 3));
  });
  tole = new THREE.CanvasTexture(c);
  tole.colorSpace = THREE.SRGBColorSpace;
  return tole;
}

function atelier() {
  const M = {
    blanc: mat(0xd9d2c8, 0.55, 0.1, { map: peinture() }), or: mat(0xb9893f, 0.35, 0.7), gris: mat(0x7d7f84, 0.4, 0.7), noir: mat(0x1c1d21, 0.8),
    roue: mat(0x3a3a3d, 0.55, 0.6), verre: mat(0x0a1420, 0.1, 0.4), panneau: mat(0x16233f, 0.3, 0.4), poussiere: mat(0x9a5a34, 1, 0),
    oeil: mat(0x9be7ff, 0.3, 0, { emissive: 0x3fc8ff, emissiveIntensity: 0 }),
  };
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M[m]);
    o.position.set(x, y, z);
    return o;
  };
  const tube = (a, b, r, m, r2 = r) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, from.distanceTo(to), 10), M[m]);
    o.position.copy(from).add(to).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
    return o;
  };
  const wheel = (r, w, x, z) => {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x4a4a4e, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
    rim.rotation.z = Math.PI / 2;
    g.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, w * 0.8, 14), M.gris);
    hub.rotation.z = Math.PI / 2;
    g.add(hub);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.add(tube([0, 0, 0], [0, Math.cos(a) * r, Math.sin(a) * r], r * 0.05, "gris"));
    }
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, r * 0.07, r * 0.05), M.roue);
      lug.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
      lug.rotation.x = a;
      g.add(lug);
    }
    g.position.set(x, r, z);
    return g;
  };
  return { M, box, tube, wheel };
}

/** Châssis à six roues, mât à tête mobile, bras. Devant : -z. Rend { group, tete, bras, coude, oeil }. */
function rover({ box, tube, wheel, M }, { L, l, sol, r, large, mat: mast, atome, ailes, plateau }) {
  const group = new THREE.Group();
  [-1, 1].forEach((side) => {
    const x = side * (large / 2);
    const zs = [-L * 0.52, L * 0.02, L * 0.5];
    zs.forEach((z) => group.add(wheel(r, r * 0.8, x, z)));
    const xi = x - side * r * 0.5;
    group.add(tube([xi, sol, -L * 0.05], [xi, r * 1.5, -L * 0.52], r * 0.11, "gris"));
    group.add(tube([xi, sol, -L * 0.05], [xi, r * 1.55, L * 0.26], r * 0.11, "gris"));
    group.add(tube([xi, r * 1.55, L * 0.26], [xi, r, L * 0.02], r * 0.1, "gris"));
    group.add(tube([xi, r * 1.55, L * 0.26], [xi, r, L * 0.5], r * 0.1, "gris"));
    group.add(tube([xi, r * 1.5, -L * 0.52], [xi, r, -L * 0.52], r * 0.1, "gris"));
  });
  const h = L * 0.16;
  group.add(box(l, h, L * 0.66, "blanc", 0, sol + h / 2, 0));
  group.add(box(l * 1.03, h * 0.35, L * 0.68, "or", 0, sol + h * 0.12, 0));
  const top = sol + h;
  if (plateau) {
    const wing = (w, d, x, z, turn = 0) => {
      const p = new THREE.Group();
      p.add(box(w, 0.025, d, "gris"));
      p.add(box(w * 0.96, 0.012, d * 0.96, "panneau", 0, 0.016));
      const veil = box(w * 0.97, 0.008, d * 0.97, "poussiere", 0, 0.026);
      veil.material = M.poussiere.clone();
      veil.material.transparent = true;
      veil.name = "poussiere";
      p.add(veil);
      for (let i = 1; i < 5; i++) p.add(box(w * 0.97, 0.004, 0.006, "gris", 0, 0.024, (i / 5 - 0.5) * d));
      p.position.set(x, top + 0.03, z);
      p.rotation.z = turn;
      group.add(p);
    };
    wing(l * 1.05, L * 0.72, 0, 0);
    if (ailes === "papillon") {
      wing(l * 0.9, L * 0.5, -l * 0.98, -L * 0.16, -0.05);
      wing(l * 0.9, L * 0.5, l * 0.98, -L * 0.16, 0.05);
      wing(l * 0.8, L * 0.42, -l * 0.9, L * 0.34, -0.05);
      wing(l * 0.8, L * 0.42, l * 0.9, L * 0.34, 0.05);
    } else if (ailes) {
      wing(l * 0.55, L * 0.5, -l * 0.78, L * 0.05);
      wing(l * 0.55, L * 0.5, l * 0.78, L * 0.05);
      wing(l * 0.9, L * 0.28, 0, L * 0.48);
    }
  } else {
    for (let i = 0; i < 9; i++) group.add(box(l * (0.12 + (i % 3) * 0.07), 0.05 + (i % 4) * 0.03, L * 0.09, ["gris", "blanc", "noir", "or"][i % 4], (((i * 37) % 10) / 10 - 0.45) * l * 0.8, top + 0.04, (((i * 53) % 10) / 10 - 0.4) * L * 0.55));
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(l * 0.15, l * 0.15, 0.05, 6), M.or).translateX(l * 0.28).translateY(top + 0.16).translateZ(L * 0.16));
  }
  if (atome) {
    // Pile nucléaire à l'arrière, ailettes blanches
    const pile = new THREE.Group();
    pile.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.62, 16), M.gris));
    for (let i = 0; i < 8; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 0.18), M.blanc);
      const a = (i / 8) * Math.PI * 2;
      fin.position.set(Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22);
      fin.rotation.y = a;
      pile.add(fin);
    }
    pile.position.set(0, top + 0.02, L * 0.46);
    pile.rotation.x = 1.0;
    group.add(pile);
  }
  // Mât et tête
  const mx = l * 0.28, mz = -L * 0.24;
  group.add(tube([mx, top, mz], [mx, mast - 0.12, mz], 0.045, "blanc", 0.035));
  const tete = new THREE.Group();
  tete.position.set(mx, mast, mz);
  const k = atome ? 1 : ailes === "papillon" ? 0.8 : 0.72;
  tete.add(box(0.44 * k, 0.24 * k, 0.26 * k, "blanc"));
  const lens = (x, y, radius) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.05, 18), M.verre);
    o.rotation.x = Math.PI / 2;
    o.position.set(x * k, y * k, -0.15 * k);
    tete.add(o);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.18, 8, 20), M.gris);
    ring.position.set(x * k, y * k, -0.175 * k);
    tete.add(ring);
  };
  if (atome) lens(0, 0.02, 0.085);
  lens(-0.14, -0.03, 0.035 + 0.02 * !atome);
  lens(0.14, -0.03, 0.035 + 0.02 * !atome);
  const oeil = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), M.oeil);
  oeil.position.set(0.19 * k, 0.085 * k, -0.135 * k);
  tete.add(oeil);
  group.add(tete);
  // Bras : épaule à l'avant, coude, outil
  const reach = L * (atome ? 0.36 : 0.3);
  const bras = new THREE.Group();
  bras.position.set(-l * 0.2, sol + h * 0.5, -L * 0.34);
  bras.add(tube([0, 0, 0], [0, 0, -reach], 0.045, "gris"));
  const coude = new THREE.Group();
  coude.position.z = -reach;
  coude.add(tube([0, 0, 0], [0, 0, -reach * 0.9], 0.038, "gris"));
  const main = new THREE.Group();
  main.position.z = -reach * 0.95;
  main.add(box(0.16, 0.14, 0.14, "noir"), box(0.05, 0.22, 0.05, "or", 0.07, 0.05, -0.04), box(0.05, 0.22, 0.05, "or", -0.07, 0.05, -0.04), box(0.04, 0.2, 0.04, "blanc", 0, 0.08, -0.05));
  coude.add(main);
  bras.add(coude);
  group.add(bras);
  // Antenne
  const disque = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 6), M.blanc);
  disque.position.set(-l * 0.32, top + 0.26, L * 0.12);
  disque.rotation.z = 0.5;
  group.add(disque, tube([-l * 0.32, top, L * 0.12], [-l * 0.32, top + 0.25, L * 0.12], 0.015, "gris"));
  return { group, tete, bras, coude, oeil, M };
}

function petit(a) {
  const r = rover(a, { L: 0.62, l: 0.36, sol: 0.17, r: 0.065, large: 0.46, mat: 0.44, plateau: true });
  r.tete.scale.setScalar(0.42);
  r.bras.scale.setScalar(0.75);
  return r;
}

function fixe(a) {
  const { box, tube, M } = a;
  const group = new THREE.Group();
  const pont = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.16, 24), M.blanc);
  pont.position.y = 0.72;
  group.add(pont, box(0.6, 0.22, 0.5, "or", 0, 0.9, 0.1));
  for (let i = 0; i < 3; i++) {
    const b = (i / 3) * Math.PI * 2 + 0.5;
    const x = Math.sin(b), z = Math.cos(b);
    group.add(tube([x * 0.6, 0.66, z * 0.6], [x * 1.1, 0.05, z * 1.1], 0.035, "gris"));
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.05, 16), M.gris);
    foot.position.set(x * 1.1, 0.03, z * 1.1);
    group.add(foot);
  }
  [-1, 1].forEach((side) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.07, 0.02, 20), M.panneau);
    disc.position.set(side * 1.95, 0.78, 0);
    const veil = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.01, 20), M.poussiere.clone());
    veil.material.transparent = true;
    veil.name = "poussiere";
    veil.position.set(side * 1.95, 0.797, 0);
    group.add(disc, veil, tube([side * 0.7, 0.74, 0], [side * 0.95, 0.77, 0], 0.03, "gris"));
    for (let i = 0; i < 10; i++) {
      const b = (i / 10) * Math.PI * 2;
      group.add(tube([side * 1.95, 0.8, 0], [side * 1.95 + Math.cos(b) * 1.05, 0.8, Math.sin(b) * 1.05], 0.006, "gris"));
    }
  });
  // Le dôme du sismomètre, posé devant
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.blanc);
  dome.scale.y = 0.75;
  dome.position.set(-0.75, 0.02, -1.5);
  group.add(dome, tube([-0.7, 0.04, -1.2], [-0.2, 0.62, -0.7], 0.012, "or"));
  const tete = new THREE.Group();
  tete.position.set(0.25, 1.2, -0.25);
  tete.add(box(0.2, 0.14, 0.16, "blanc"));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), M.verre);
  lens.rotation.x = Math.PI / 2;
  lens.position.z = -0.09;
  const oeil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), M.oeil);
  oeil.position.set(0.075, 0.045, -0.085);
  tete.add(lens, oeil);
  group.add(tete, tube([0.25, 0.9, -0.25], [0.25, 1.14, -0.25], 0.025, "gris"));
  const bras = new THREE.Group();
  bras.position.set(-0.35, 0.86, -0.35);
  bras.add(tube([0, 0, 0], [0, 0, -0.85], 0.035, "gris"));
  const coude = new THREE.Group();
  coude.position.z = -0.85;
  coude.add(tube([0, 0, 0], [0, 0, -0.7], 0.03, "gris"), box(0.16, 0.14, 0.2, "gris", 0, 0, -0.78), box(0.03, 0.16, 0.03, "or", 0.05, 0.05, -0.88), box(0.03, 0.16, 0.03, "or", -0.05, 0.05, -0.88));
  bras.add(coude);
  group.add(bras);
  return { group, tete, bras, coude, oeil, M };
}

const FORMES = {
  grand: (a) => rover(a, { L: 2.9, l: 1.5, sol: 0.72, r: 0.26, large: 2.5, mat: 2.15, atome: true }),
  moyen: (a) => rover(a, { L: 1.6, l: 0.9, sol: 0.42, r: 0.125, large: 1.35, mat: 1.42, plateau: true, ailes: true }),
  papillon: (a) => rover(a, { L: 1.8, l: 0.95, sol: 0.45, r: 0.15, large: 1.5, mat: 1.7, plateau: true, ailes: "papillon" }),
  petit,
  fixe,
};

/** Construit un robot animé ; `regarder` : point à suivre des yeux, dans son repère. */
export function creerRobot(fiche) {
  const r = FORMES[fiche.forme](atelier());
  const veils = [];
  r.group.traverse((o) => { if (o.name === "poussiere") veils.push(o.material); });
  const repos = { bras: -0.5, coude: 1.15 };
  // Ombre au pied, pour qu'il soit bien posé
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d"), fond = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  fond.addColorStop(0, "rgba(20,8,4,.85)");
  fond.addColorStop(0.55, "rgba(20,8,4,.5)");
  fond.addColorStop(1, "rgba(20,8,4,0)");
  ctx.fillStyle = fond;
  ctx.fillRect(0, 0, 64, 64);
  const ombre = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -400 }));
  const taille = new THREE.Box3().setFromObject(r.group).getSize(new THREE.Vector3());
  ombre.scale.set(taille.x * 1.5, 1, Math.min(taille.z, taille.x * 1.6) * 1.4);
  ombre.position.y = 0.05;
  ombre.renderOrder = 5;
  r.group.add(ombre);
  let eveil = fiche.dort ? 0 : 1;
  let salut = 0;
  let clock = Math.random() * 10;
  const aim = new THREE.Vector3(0, 1, -4);
  const want = new THREE.Vector3();
  return {
    group: r.group,
    fiche,
    tete: r.tete.position.y, // hauteur de la tête, pour la bulle
    /** `coucou` : on lui fait signe ; `cible` : position du vaisseau dans son repère. */
    update(dt, coucou, cible) {
      clock += dt;
      if (coucou) eveil = Math.min(1, eveil + dt / 2.2);
      salut += ((coucou && eveil > 0.9 ? 1 : 0) - salut) * Math.min(1, dt * 3);
      veils.forEach((m) => { m.opacity = fiche.dort ? 0.9 * (1 - eveil) + 0.06 : 0.25; });
      // La tête : baissée quand il dort ; sinon elle flâne, ou se tourne vers le visiteur
      if (coucou && cible) want.copy(cible).sub(r.tete.position);
      else want.set(Math.sin(clock * 0.31) * 3, Math.sin(clock * 0.2) * 0.5 - 0.3, -4);
      want.normalize();
      want.y = want.y * eveil - (1 - eveil) * 0.9;
      aim.lerp(want, Math.min(1, dt * 2.4));
      const yaw = Math.atan2(-aim.x, -aim.z), pitch = Math.atan2(aim.y, Math.hypot(aim.x, aim.z));
      r.tete.rotation.set(THREE.MathUtils.clamp(pitch, -0.9, 0.9) + salut * Math.sin(clock * 5.2) * 0.1, yaw, salut * Math.sin(clock * 2.6) * 0.16, "YXZ");
      // Le bras : replié, puis levé pour faire signe
      r.bras.rotation.x = THREE.MathUtils.lerp(repos.bras, 1.05, salut);
      r.coude.rotation.x = THREE.MathUtils.lerp(repos.coude + 1.1, 0.35, salut);
      r.bras.rotation.z = 0;
      r.coude.rotation.y = salut * Math.sin(clock * 7) * 0.55;
      r.bras.rotation.y = salut * Math.sin(clock * 3.5) * 0.16;
      r.M.oeil.emissiveIntensity = eveil * (coucou ? 5 + 3 * Math.sin(clock * 9) : 2.5);
      return eveil;
    },
    liberer() {
      r.group.traverse((o) => { o.geometry?.dispose(); if (o.material?.map !== tole) o.material?.map?.dispose(); o.material?.dispose(); });
    },
  };
}
