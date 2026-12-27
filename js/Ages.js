/**
 * Ton âge et ton poids sur chaque planète : près d'une planète, on donne sa date de naissance
 * et on repart avec une carte à partager. Rien n'est envoyé ni enregistré.
 */
import { t, LOCALE, bodyName } from "./i18n.js";

const DAY = 86400000;
// Pesanteur en surface (Terre = 1) ; pour les géantes, au niveau des nuages
const GRAVITY = { mercury: 0.378, venus: 0.907, earth: 1, mars: 0.379, jupiter: 2.53, saturn: 1.07, uranus: 0.89, neptune: 1.14, pluto: 0.063 };
const WORDS = {
  mercury: ["mercurien", "Mercurian"], venus: ["vénusien", "Venusian"], earth: ["terrestre", "Earth"],
  mars: ["martien", "Martian"], jupiter: ["jovien", "Jovian"], saturn: ["saturnien", "Saturnian"],
  uranus: ["uranien", "Uranian"], neptune: ["neptunien", "Neptunian"], pluto: ["plutonien", "Plutonian"],
};

const number = (n, digits = 0) => n.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function ageOn(birth, periodDays, now = Date.now()) {
  const years = (now - birth) / DAY / periodDays;
  const next = new Date(birth + (Math.floor(years) + 1) * periodDays * DAY);
  return { years, next };
}

function ageText(planet, years) {
  const [fr, en] = WORDS[planet];
  // Sous deux ans, les décimales racontent quelque chose
  const value = years < 2 ? number(Math.floor(years * 100) / 100, 2) : number(Math.floor(years));
  return t(`J'ai ${value} an${years >= 2 ? "s" : ""} ${fr}${years >= 2 ? "s" : ""}`, `I am ${value} ${en} year${years === 1 ? "" : "s"} old`);
}

function drawCard(photo, planet, birth, period, weight) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d");
  g.fillStyle = "#0a1220";
  g.fillRect(0, 0, 1080, 1350);
  // La vue du cockpit, recadrée au centre
  const side = Math.min(photo.width, photo.height);
  g.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 90, 60, 900, 900);
  g.strokeStyle = "#00d2ff";
  g.lineWidth = 4;
  g.strokeRect(90, 60, 900, 900);
  const { years, next } = ageOn(birth, period);
  g.textAlign = "center";
  const line = (text, y, font, color) => {
    g.font = font;
    g.fillStyle = color;
    g.fillText(text, 540, y, 980);
  };
  line(ageText(planet, years), 1062, "bold 76px Georgia, serif", "#ffd166");
  const date = next.toLocaleDateString(LOCALE, { dateStyle: "long" });
  line(t(`Prochain anniversaire sur ${bodyName(planet)} : ${date}`, `Next birthday on ${bodyName(planet)}: ${date}`), 1132, "32px Georgia, serif", "#ffffff");
  if (weight) line(t(`Ma balance y afficherait ${number(weight * GRAVITY[planet], 1)} kg`, `My scale would read ${number(weight * GRAVITY[planet], 1)} kg there`), 1190, "32px Georgia, serif", "#9be7ff");
  line(t("Et toi ? solarsys.netlify.app", "How about you? solarsys.netlify.app"), 1290, "bold 34px Georgia, serif", "#00d2ff");
  return c;
}

export function setupAges(ctx) {
  const world = document.getElementById("world");
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-age";
  button.className = "context-action hidden";
  const modal = document.createElement("div");
  modal.id = "age-modal";
  modal.className = "card-modal hidden";
  world.append(button, modal);

  let birthValue = "";
  let weightValue = "";
  let near = null;

  const close = () => modal.classList.add("hidden");
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  const open = (planet) => {
    const id = planet.data.name;
    ctx.render(); // le canvas WebGL n'est lisible que juste après un rendu
    const photo = document.createElement("canvas");
    photo.width = ctx.renderer.domElement.width;
    photo.height = ctx.renderer.domElement.height;
    photo.getContext("2d").drawImage(ctx.renderer.domElement, 0, 0);

    modal.innerHTML = `<div class="card-box age-box">
      <h2>${t(`Ton âge sur ${bodyName(id)}`, `Your age on ${bodyName(id)}`)}</h2>
      <label>${t("Ta date de naissance", "Your date of birth")}<input type="date" id="age-birth" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" value="${birthValue}"></label>
      <label>${t("Ton poids en kg (facultatif, affiché sur la carte)", "Your weight in kg (optional, shown on the card)")}<input type="number" id="age-weight" min="1" max="400" inputmode="decimal" value="${weightValue}"></label>
      <img class="hidden" alt="${t("Ta carte", "Your card")}">
      <table class="hidden"></table>
      <div><button type="button" class="card-action hidden" data-do="share">${t("Envoyer", "Send")}</button>
      <a class="card-action hidden" download="mon-age-${id}.jpg">${t("Télécharger", "Download")}</a>
      <button type="button" class="card-action" data-do="close">${t("Fermer", "Close")}</button></div></div>`;
    const $ = (s) => modal.querySelector(s);
    const [birthInput, weightInput, img, table, share, link] = ["#age-birth", "#age-weight", "img", "table", '[data-do="share"]', "a"].map($);
    let file = null;
    let turn = 0;

    const refresh = () => {
      birthValue = birthInput.value;
      weightValue = weightInput.value;
      const birth = new Date(`${birthValue}T12:00:00`).getTime();
      const ok = birth > new Date(1900, 0, 1).getTime() && birth < Date.now();
      [img, table, link].forEach((el) => el.classList.toggle("hidden", !ok));
      share.classList.add("hidden");
      if (!ok) return;
      const weight = Number(weightValue) > 0 && Number(weightValue) <= 400 ? Number(weightValue) : 0;
      const card = drawCard(photo, id, birth, planet.data.orbital_period_days, weight);
      img.src = link.href = card.toDataURL("image/jpeg", 0.9);
      table.innerHTML = ctx.planets.filter((p) => GRAVITY[p.data.name]).map((p) => {
        const { years } = ageOn(birth, p.data.orbital_period_days);
        return `<tr><th>${bodyName(p.data.name)}</th><td>${number(years, years < 10 ? 2 : 1)} ${t("ans", "years")}</td>${weight ? `<td>${number(weight * GRAVITY[p.data.name], 1)} kg</td>` : ""}</tr>`;
      }).join("");
      const mine = ++turn;
      card.toBlob((blob) => {
        if (mine !== turn) return;
        file = new File([blob], `mon-age-${id}.jpg`, { type: "image/jpeg" });
        if (navigator.canShare?.({ files: [file] })) share.classList.remove("hidden");
      }, "image/jpeg", 0.9);
    };
    birthInput.addEventListener("input", refresh);
    weightInput.addEventListener("input", refresh);
    share.addEventListener("click", () => navigator.share({ files: [file], text: "https://solarsys.netlify.app/" }).catch(() => {}));
    $('[data-do="close"]').addEventListener("click", close);
    refresh();
    modal.classList.remove("hidden");
  };

  button.addEventListener("click", () => near && open(near));

  return {
    update() {
      const here = ctx.position();
      const found = ctx.ship?.isWarping ? null : ctx.planets.find((p) => GRAVITY[p.data.name]
        && here.distanceTo(p.mesh.position) < Math.max(300, p.visualRadius * 16)) || null;
      if (found === near) return;
      near = found;
      button.classList.toggle("hidden", !near);
      if (near) button.textContent = t(`🎂 Ton âge sur ${bodyName(near.data.name)}`, `🎂 Your age on ${bodyName(near.data.name)}`);
    },
  };
}
