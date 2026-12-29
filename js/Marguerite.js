/**
 * Où est Marguerite ? La vache que le troupeau cherche dans l'intro : un indice, « tu chauffes, tu gèles »,
 * et un diplôme pour qui la retrouve.
 */
import * as THREE from "three";
import { t, LANG, LOCALE } from "./i18n.js";
import { distanceKm, formatKm } from "./Echelle.js";
import { buildCow } from "./Cow.js";
import { stamp } from "./Carnet.js";

// Cachettes : derrière une planète (vue du Soleil) ou près d'une destination
const HIDEOUTS = [
  { planet: "saturn", clue: ["Elle a toujours aimé les bagues.", "She always had a thing for rings."] },
  { planet: "mars", clue: ["Elle voulait voir rouge, comme un taureau.", "She wanted to see red, like a bull."] },
  { planet: "jupiter", clue: ["Elle a choisi le plus gros pâturage du système.", "She picked the biggest meadow in the system."] },
  { planet: "neptune", clue: ["Partie au frais, tout au bout, chez le grand bleu.", "Gone somewhere cool, far out, with the big blue one."] },
  { planet: "venus", clue: ["Frileuse, elle cherchait le coin le plus chaud.", "She feels the cold, so she went for the hottest spot."] },
  { planet: "pluto", clue: ["Vexée d'être en orbite, elle console un autre déclassé.", "She is comforting another one who got demoted."] },
  { poi: "voyager-1", clue: ["Elle est allée le plus loin possible dire bonjour à une vieille dame de 1977.", "She went as far as she could to greet an old lady from 1977."] },
  { poi: "lagrange-l2", clue: ["Elle pose pour un télescope.", "She is posing for a telescope."] },
];
const clueOf = (spot) => spot.clue[LANG === "en" ? 1 : 0];

export function setupMarguerite(ctx) {
  const world = document.getElementById("world");
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-cow";
  button.innerHTML = `🐄 <span>${t("Où est Marguerite ?", "Where is Marguerite?")}</span>`;
  document.getElementById("explore-bar").appendChild(button);

  const panel = document.createElement("div");
  panel.id = "cow-panel";
  panel.className = "explore-panel hidden";
  const modal = document.createElement("div");
  modal.id = "diploma-modal";
  modal.className = "card-modal hidden";
  world.append(panel, modal);

  const cow = buildCow();
  cow.visible = false;
  ctx.scene.add(cow);
  const light = new THREE.PointLight(0xfff2d8, 2, 260, 0);
  light.position.set(0, 14, 0);
  cow.add(light);

  let spot = null;
  let previous = -1;
  let last = Infinity;
  const lastPos = new THREE.Vector3();
  let since = 0;

  const place = () => {
    if (spot.planet) {
      const planet = ctx.planets.find((p) => p.data.name === spot.planet);
      const away = planet.mesh.position.clone().normalize();
      cow.position.copy(planet.mesh.position).addScaledVector(away, planet.visualRadius * 3 + 300);
      return Math.max(350, planet.visualRadius * 0.6);
    }
    const poi = ctx.pois.find((p) => p.data.id === spot.poi);
    // Près de L2, petit et proche de la Terre, elle se serre contre la station
    const scale = poi.nearEarth ? 0.12 : 1;
    cow.position.copy(poi.mesh.position).add(new THREE.Vector3(-420, -160, -520).multiplyScalar(scale));
    return 260 * scale;
  };

  const stop = () => {
    spot = null;
    cow.visible = false;
    panel.classList.add("hidden");
    button.classList.remove("active");
  };

  button.addEventListener("click", () => {
    if (spot) return stop();
    let index;
    do index = Math.floor(Math.random() * HIDEOUTS.length);
    while (index === previous);
    previous = index;
    spot = HIDEOUTS[index];
    last = Infinity;
    since = 1;
    // Près d'une géante, il faut une vache à la hauteur pour l'apercevoir
    const planet = ctx.planets.find((p) => p.data.name === spot.planet);
    cow.scale.setScalar(Math.max(7, (planet?.visualRadius || 0) / 50));
    cow.visible = true;
    place();
    button.classList.add("active");
    panel.innerHTML = `<p>${t("Les copines attendent Marguerite. Indice :", "The herd is waiting for Marguerite. Clue:")}<br><em>${clueOf(spot)}</em></p><strong></strong>`;
    panel.classList.remove("hidden");
  });

  const found = () => {
    const where = clueOf(spot);
    stop();
    stamp("marguerite");
    ctx.audio?.moo(0);
    showDiploma(modal, where);
  };

  return {
    update(dt) {
      if (!spot) return;
      const radius = place();
      cow.rotation.x += dt * 0.5;
      cow.rotation.y += dt * 0.7;
      const distance = ctx.position().distanceTo(cow.position);
      if (distance <= radius) return found();
      since += dt;
      if (since < 0.6) return;
      since = 0;
      // Tant que le vaisseau ne bouge pas, pas de « chaud / froid » (les planètes, elles, avancent)
      const moved = lastPos.distanceTo(ctx.position()) > 5;
      lastPos.copy(ctx.position());
      const trend = !moved ? "🤔" : distance < last - 1 ? t("Tu chauffes 🔥", "Getting warmer 🔥") : distance > last + 1 ? t("Tu refroidis 🥶", "Getting colder 🥶") : "🤔";
      last = distance;
      const near = distance < 1500 ? t("Tu l'entends presque ! Regarde autour.", "You can almost hear her! Look around.") : trend;
      panel.querySelector("strong").textContent = `${near} · ${formatKm(distanceKm(ctx.position(), cow.position, ctx.pois))}`;
    },
  };
}

function drawDiploma(name, where) {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 850;
  const g = c.getContext("2d");
  g.fillStyle = "#f7f0dc";
  g.fillRect(0, 0, 1200, 850);
  g.strokeStyle = "#8a6a2f";
  g.lineWidth = 10;
  g.strokeRect(30, 30, 1140, 790);
  g.lineWidth = 2;
  g.strokeRect(52, 52, 1096, 746);
  g.fillStyle = "#2b2118";
  g.textAlign = "center";
  const line = (text, y, font) => {
    g.font = font;
    g.fillText(text, 600, y, 1040);
  };
  line("🐄", 170, "90px serif");
  line(t("DIPLÔME DE BOUVIER INTERSTELLAIRE", "DIPLOMA OF INTERSTELLAR COWHERD"), 265, "bold 46px Georgia, serif");
  line(t("décerné à", "awarded to"), 340, "italic 30px Georgia, serif");
  line(name || t("Un héros anonyme", "An anonymous hero"), 420, "bold 60px Georgia, serif");
  line(t("qui a retrouvé Marguerite, vache normande égarée dans l'espace.", "who found Marguerite, a Norman cow lost in space."), 505, "30px Georgia, serif");
  line(`« ${where} »`, 565, "italic 26px Georgia, serif");
  line(t("La crémière vous remercie. Le camembert aussi.", "The dairy thanks you. So does the camembert."), 640, "26px Georgia, serif");
  line(`Sées, ${new Date().toLocaleDateString(LOCALE, { dateStyle: "long" })}`, 720, "24px Georgia, serif");
  line("solarsys.netlify.app", 770, "bold 24px Georgia, serif");
  return c;
}

function showDiploma(modal, where) {
  modal.innerHTML = `<div class="card-box">
    <h2>${t("MEUH ! Tu l'as retrouvée !", "MOO! You found her!")}</h2>
    <img alt="${t("Ton diplôme", "Your diploma")}">
    <input type="text" maxlength="30" placeholder="${t("Ton prénom pour le diplôme", "Your name for the diploma")}">
    <div><a class="card-action" download="diplome-marguerite.png">${t("Télécharger", "Download")}</a>
    <button type="button" class="card-action">${t("Fermer", "Close")}</button></div></div>`;
  const [img, input, link, close] = ["img", "input", "a", "button"].map((s) => modal.querySelector(s));
  const refresh = () => {
    img.src = link.href = drawDiploma(input.value.trim(), where).toDataURL("image/png");
  };
  input.addEventListener("input", refresh);
  close.addEventListener("click", () => modal.classList.add("hidden"));
  refresh();
  modal.classList.remove("hidden");
}
