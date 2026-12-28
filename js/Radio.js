/**
 * « Allô la Terre ? » : un message part de la position du vaisseau à la vitesse de la lumière.
 * Et, près de Voyager 1, le compteur de son éloignement.
 */
import { t, LOCALE } from "./i18n.js";

const C = 299792.458; // km/s
const AU = 149597871; // km
const YEAR = 31557600; // s
// Voyager 1 : un jour-lumière du Soleil le 4 février 2027, à environ 17 km/s
const VOYAGER_REF = Date.UTC(2027, 1, 4);
const LIGHT_DAY = C * 86400;
export const voyagerKm = () => LIGHT_DAY + ((Date.now() - VOYAGER_REF) / 1000) * 16.9;

const LIGHT_YEARS = {
  "orion-nebula": 1500, "pillars-of-creation": 6500, "carina-nebula": 7600, "milky-way-core": 26000,
  "large-magellanic-cloud": 163000, andromeda: 2.5e6, "fornax-a": 65e6, "deep-field": 4.6e9,
};

function duration(s) {
  if (s >= YEAR) return `${Math.round(s / YEAR).toLocaleString(LOCALE)} ${t("ans", "years")}`;
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
  if (s >= 60) return `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, "0")} s`;
  return `${s.toFixed(1).replace(".", t(",", "."))} s`;
}

// Distance affichée dans le simulateur → unités astronomiques (inverse de l'échelle des orbites)
const toAU = (v) => v.clone().setLength((Math.exp((Math.max(450, v.length()) - 450) / 2400) - 1) / 10);

/** Temps lumière vers la Terre depuis la position donnée, ou null au milieu de nulle part. */
function lightTime(ctx) {
  const pos = ctx.position();
  const poi = ctx.pois.find((p) => pos.distanceTo(p.mesh.position) <= p.interactionRadius);
  if (poi?.data.id === "lagrange-l2") return 1.5e6 / C;
  if (poi?.data.id === "voyager-1") return voyagerKm() / C;
  if (poi) {
    const years = poi.data.lightYears ?? LIGHT_YEARS[poi.data.id];
    return years ? years * YEAR : null;
  }
  if (pos.length() > 19000) return null;
  const earth = ctx.planets.find((p) => p.data.name === "earth");
  return Math.max(1.3, (toAU(pos).distanceTo(toAU(earth.mesh.position)) * AU) / C);
}

export function setupRadio(ctx) {
  const world = document.getElementById("world");
  const bar = document.createElement("div");
  bar.id = "explore-bar";
  bar.innerHTML = `<button type="button" id="btn-radio">📡 <span>${t("Allô la Terre ?", "Calling Earth?")}</span></button>`;
  const panel = document.createElement("div");
  panel.id = "radio-panel";
  panel.className = "explore-panel hidden";
  panel.setAttribute("aria-live", "polite");
  panel.innerHTML = `<p></p><div class="radio-track"><i></i><b>📨</b></div><strong></strong>`;
  const voyager = document.createElement("div");
  voyager.id = "voyager-panel";
  voyager.className = "explore-panel hidden";
  world.append(bar, panel, voyager);
  const [text, big] = [panel.querySelector("p"), panel.querySelector("strong")];
  const [fill, letter] = [panel.querySelector("i"), panel.querySelector("b")];

  let timer = null;
  let closing = null;
  const stop = () => {
    clearInterval(timer);
    clearTimeout(closing);
    panel.classList.add("hidden");
  };

  bar.querySelector("#btn-radio").addEventListener("click", () => {
    if (!panel.classList.contains("hidden")) return stop();
    const total = lightTime(ctx);
    panel.classList.remove("hidden");
    fill.style.width = letter.style.left = "0%";
    if (total === null) {
      text.textContent = t("Tu es perdu dans le grand vide. Rapproche-toi d'une destination pour capter.", "You are lost in the void. Get closer to a destination to get a signal.");
      big.textContent = "📵";
      closing = setTimeout(stop, 7000);
      return;
    }
    // Les longs trajets sont accélérés : 12 secondes au maximum
    const show = Math.min(12, total < 6 ? total : 5 + Math.log10(total) * 1.1);
    const speed = total / show;
    text.textContent = speed > 1.5
      ? t("Message envoyé à la vitesse de la lumière (affichage accéléré).", "Message sent at the speed of light (fast-forwarded).")
      : t("Message envoyé à la vitesse de la lumière, en temps réel.", "Message sent at the speed of light, in real time.");
    const start = performance.now();
    timer = setInterval(() => {
      const k = Math.min(1, (performance.now() - start) / (show * 1000));
      fill.style.width = letter.style.left = `${k * 100}%`;
      big.textContent = duration(total * k);
      if (k < 1) return;
      clearInterval(timer);
      big.textContent = `🌍 ${duration(total)}`;
      text.textContent = total >= YEAR
        ? t("La Terre le recevra dans ce délai. Ne reste pas près du téléphone.", "Earth will get it after that long. Do not wait by the phone.")
        : t("Reçu ! La réponse mettra aussi longtemps à revenir.", "Received! The reply will take just as long to come back.");
      closing = setTimeout(stop, 9000);
    }, 50);
  });

  const probe = ctx.pois.find((p) => p.data.id === "voyager-1");
  setInterval(() => {
    const near = probe && !document.body.classList.contains("launching")
      && ctx.position().distanceTo(probe.mesh.position) <= probe.interactionRadius;
    voyager.classList.toggle("hidden", !near);
    if (!near) return;
    const km = voyagerKm();
    voyager.innerHTML = `<p>${t("Distance au Soleil (estimation)", "Distance from the Sun (estimate)")}</p>
      <strong>${Math.round(km).toLocaleString(LOCALE)} km</strong>
      <p>${t("La lumière met", "Light takes")} ${duration(km / C)}</p>`;
  }, 200);
}
