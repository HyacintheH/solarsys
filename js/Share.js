/**
 * Partager SolarSys : le lien mène au décollage, directement dans le simulateur,
 * ou à l'endroit exact où se trouve le visiteur.
 */
import * as THREE from "three";
import { t, LANG, bodyName } from "./i18n.js";

const HOME = `https://solarsys.netlify.app/${LANG === "en" ? "en/" : ""}`;

/** L'astre ou la destination tout proche : { id, name }, ou null en plein vide. */
export function placeOf(ctx) {
  const here = ctx.position();
  const planet = ctx.planets.find((p) => here.distanceTo(p.mesh.position) <= p.visualRadius * 12 + 200);
  if (planet) return { id: planet.data.name, name: bodyName(planet.data.name) };
  const poi = ctx.pois.find((p) => here.distanceTo(p.mesh.position) <= p.interactionRadius);
  if (!poi) return null;
  const at = new THREE.Vector3();
  const body = poi.bodies?.find((b) => here.distanceTo(b.mesh.getWorldPosition(at)) <= Math.max(b.radius, 25) * 12);
  return body
    ? { id: `${poi.data.id}:${body.key}`, name: body.center ? poi.data.name : `${poi.data.name} ${body.data.letter}` }
    : { id: poi.data.id, name: poi.data.name };
}

/** Lien qui dépose le visiteur au même endroit, sans passer par le décollage. */
export const linkTo = (place) => (place ? `${HOME}?goto=${place.id}` : `${HOME}?skip=1`);

export function setupShare(ctx) {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-share";
  button.innerHTML = `🔗 <span>${t("Partager", "Share")}</span>`;
  document.getElementById("explore-bar").prepend(button);
  const modal = document.createElement("div");
  modal.id = "share-modal";
  modal.className = "card-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", t("Partager SolarSys", "Share SolarSys"));
  document.getElementById("world").appendChild(modal);
  const close = () => modal.classList.add("hidden");

  button.addEventListener("click", () => {
    const place = placeOf(ctx);
    const choices = [
      place && [linkTo(place), t(`Ici même : ${place.name}`, `Right here: ${place.name}`), t("On arrive devant, sans l'intro", "Arrives in front of it, no intro")],
      [linkTo(null), t("Dans le simulateur", "In the simulator"), t("En orbite autour de la Terre, sans l'intro", "In orbit around Earth, no intro")],
      [HOME, t("Depuis le début", "From the start"), t("Avec le décollage de Normandie", "With the lift-off from Normandy")],
    ].filter(Boolean);
    modal.innerHTML = `<div class="card-box share-box">
      <h2>${t("Où arrivera ton invité ?", "Where will your guest arrive?")}</h2>
      <div class="share-choices">${choices.map(([url, title, detail], i) => `<label>
        <input type="radio" name="share" value="${url}"${i ? "" : " checked"}><span><strong>${title}</strong>${detail}</span></label>`).join("")}</div>
      <output></output>
      <div><button type="button" class="card-action hidden" data-do="send">${t("Envoyer", "Send")}</button>
      <button type="button" class="card-action" data-do="copy">${t("Copier le lien", "Copy link")}</button>
      <button type="button" class="card-action" data-do="close">${t("Fermer", "Close")}</button></div></div>`;
    const output = modal.querySelector("output");
    const copy = modal.querySelector('[data-do="copy"]');
    const send = modal.querySelector('[data-do="send"]');
    const url = () => modal.querySelector("input:checked").value;
    const refresh = () => {
      output.textContent = url();
      copy.textContent = t("Copier le lien", "Copy link");
    };
    modal.querySelectorAll("input").forEach((input) => input.addEventListener("change", refresh));
    refresh();
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url());
        copy.textContent = t("Copié ✓", "Copied ✓");
      } catch {
        getSelection().selectAllChildren(output); // presse-papiers refusé : le lien est prêt à copier à la main
      }
    });
    if (navigator.share) {
      send.classList.remove("hidden");
      send.addEventListener("click", () => navigator.share({ title: "SolarSys", url: url() }).catch(() => {}));
    }
    modal.querySelector('[data-do="close"]').addEventListener("click", close);
    modal.classList.remove("hidden");
  });
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}
