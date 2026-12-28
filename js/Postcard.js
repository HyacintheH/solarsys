/**
 * La carte postale : une photo depuis le cockpit, « Bons baisers de… », à garder ou à envoyer.
 */
import { t, LOCALE, bodyName } from "./i18n.js";

const FROM_FR = {
  sun: "du Soleil", mercury: "de Mercure", venus: "de Vénus", earth: "de la Terre", mars: "de Mars",
  jupiter: "de Jupiter", saturn: "de Saturne", uranus: "d'Uranus", neptune: "de Neptune", pluto: "de Pluton",
  "lagrange-l2": "du point L2", "voyager-1": "de chez Voyager 1", "orion-nebula": "de la nébuleuse d'Orion",
  "pillars-of-creation": "des Piliers de la Création", "carina-nebula": "de la nébuleuse de la Carène",
  "milky-way-core": "du cœur de la Voie lactée", "large-magellanic-cloud": "du Grand Nuage de Magellan",
  andromeda: "d'Andromède", "fornax-a": "de Fornax A", "deep-field": "du champ profond",
  proxima: "de Proxima du Centaure", "trappist-1": "de TRAPPIST-1", "kepler-90": "de Kepler-90",
};

function greeting(ctx) {
  const pos = ctx.position();
  const poi = ctx.pois.find((p) => pos.distanceTo(p.mesh.position) <= p.interactionRadius);
  const planet = ctx.planets.find((p) => pos.distanceTo(p.mesh.position) <= p.visualRadius * 12 + 200);
  const id = planet?.data.name || poi?.data.id;
  const from = id ? FROM_FR[id] : "de l'espace";
  const name = planet ? bodyName(planet.data.name) : poi?.data.name;
  return t(`Bons baisers ${from || "de l'espace"}`, `Greetings from ${name || "space"}`);
}

function drawCard(photo, title) {
  const width = 1200;
  const margin = 40;
  const inner = width - margin * 2;
  // Sur un téléphone tenu droit, on recadre autour du centre pour que la légende reste lisible
  const crop = Math.min(photo.height, Math.round(photo.width * 1.15));
  const height = Math.round((inner * crop) / photo.width);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height + margin + 190;
  const g = c.getContext("2d");
  g.fillStyle = "#fbf6e9";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(photo, 0, (photo.height - crop) / 2, photo.width, crop, margin, margin, inner, height);
  g.fillStyle = "#1d2a44";
  g.font = "italic bold 58px Georgia, serif";
  g.fillText(title, margin, height + margin + 85, inner - 170);
  g.font = "26px Georgia, serif";
  g.fillText(`${new Date().toLocaleDateString(LOCALE, { dateStyle: "long" })} · solarsys.netlify.app`, margin, height + margin + 140, inner - 170);
  // Le timbre, avec qui vous savez
  const x = width - margin - 130;
  const y = height + margin + 30;
  g.strokeStyle = "#b0452f";
  g.lineWidth = 5;
  g.setLineDash([9, 6]);
  g.strokeRect(x, y, 130, 130);
  g.font = "72px serif";
  g.textAlign = "center";
  g.fillText("🐄", x + 65, y + 90);
  return c;
}

export function setupPostcard(ctx) {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-postcard";
  button.innerHTML = `📸 <span>${t("Carte postale", "Postcard")}</span>`;
  document.getElementById("explore-bar").appendChild(button);
  const modal = document.createElement("div");
  modal.id = "postcard-modal";
  modal.className = "card-modal hidden";
  document.getElementById("world").appendChild(modal);

  button.addEventListener("click", () => {
    // Le canvas WebGL n'est lisible que juste après un rendu
    ctx.render();
    const photo = document.createElement("canvas");
    photo.width = ctx.renderer.domElement.width;
    photo.height = ctx.renderer.domElement.height;
    photo.getContext("2d").drawImage(ctx.renderer.domElement, 0, 0);
    const card = drawCard(photo, greeting(ctx));
    const url = card.toDataURL("image/jpeg", 0.9);
    modal.innerHTML = `<div class="card-box">
      <img src="${url}" alt="${t("Ta carte postale", "Your postcard")}">
      <div><button type="button" class="card-action hidden" data-do="share">${t("Envoyer", "Send")}</button>
      <a class="card-action" download="carte-postale-solarsys.jpg" href="${url}">${t("Télécharger", "Download")}</a>
      <button type="button" class="card-action" data-do="close">${t("Fermer", "Close")}</button></div></div>`;
    modal.querySelector('[data-do="close"]').addEventListener("click", () => modal.classList.add("hidden"));
    card.toBlob((blob) => {
      const file = new File([blob], "carte-postale-solarsys.jpg", { type: "image/jpeg" });
      if (!navigator.canShare?.({ files: [file] })) return;
      const share = modal.querySelector('[data-do="share"]');
      share.classList.remove("hidden");
      share.addEventListener("click", () => {
        navigator.share({ files: [file], text: "https://solarsys.netlify.app/" }).catch(() => {});
      });
    }, "image/jpeg", 0.9);
    modal.classList.remove("hidden");
  });
}
