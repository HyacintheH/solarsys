/**
 * « Allô la Terre ? » : un message part de la position du vaisseau à la vitesse de la lumière,
 * en temps réel. C'est long, c'est l'espace : on peut continuer à voler en attendant, ou accélérer.
 * Et, près de Voyager 1, le compteur de son éloignement.
 */
import { t, LOCALE } from "./i18n.js";
import { distanceKm, etoileDe, formatKm } from "./Echelle.js";

const C = 299792.458; // km/s
const DAY = 86400; // s
const YEAR = 31557600; // s
// Voyager 1 : un jour-lumière du Soleil le 4 février 2027, à environ 17 km/s
const VOYAGER_REF = Date.UTC(2027, 1, 4);
const LIGHT_DAY = C * DAY;
export const voyagerKm = () => LIGHT_DAY + ((Date.now() - VOYAGER_REF) / 1000) * 16.9;

const FAST = 6; // durée de l'accéléré, en secondes
const PRES = 6e7; // en deçà, on est « chez » une destination lointaine (rayon d'un système compris)

const nombre = (n, digits = 0) => n.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pad = (n) => String(Math.floor(n)).padStart(2, "0");

function duration(s) {
  if (s >= YEAR) return `${nombre(s / YEAR, s < 10 * YEAR ? 1 : 0)} ${t("ans", "years")}`;
  if (s >= 2 * DAY) return `${Math.floor(s / DAY)} ${t("j", "d")} ${pad((s % DAY) / 3600)} h`;
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${pad((s % 3600) / 60)} min ${pad(s % 60)} s`;
  if (s >= 60) return `${Math.floor(s / 60)} min ${pad(s % 60)} s`;
  if (s >= 0.1 || s === 0) return `${nombre(s, 1)} s`;
  return `${nombre(s * 1000, 1)} ms`;
}

/** Quand le message arrivera, à l'horloge du visiteur. */
function arrival(sentAt, total) {
  if (total >= YEAR) {
    const year = new Date(sentAt).getFullYear() + Math.round(total / YEAR);
    return year < 10000 ? t(`en ${year}`, `in ${year}`) : t(`dans ${duration(total)}`, `in ${duration(total)}`);
  }
  const at = new Date(sentAt + total * 1000);
  const time = at.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  if (at.toDateString() === new Date(sentAt).toDateString()) return t(`à ${time}`, `at ${time}`);
  const day = at.toLocaleDateString(LOCALE, {
    day: "numeric", month: "long", year: at.getFullYear() === new Date(sentAt).getFullYear() ? undefined : "numeric",
  });
  return t(`le ${day} à ${time}`, `on ${day} at ${time}`);
}

/** Temps lumière vers la Terre depuis la position actuelle, en secondes. */
function lightTime(ctx) {
  const pos = ctx.position();
  const near = ctx.pois.find((p) => pos.distanceTo(p.mesh.position) <= p.interactionRadius);
  if (near?.data.id === "lagrange-l2") return 1.5e6 / C;
  if (near?.data.id === "voyager-1") return voyagerKm() / C;
  // Autour d'une destination lointaine : sa distance connue, l'échelle logarithmique y est trop grossière
  let far = etoileDe(pos, ctx.pois) || null;
  let best = PRES;
  if (!far) ctx.pois.forEach((p) => {
    const d = pos.distanceTo(p.mesh.position);
    if (p.data.lightYears && d < best) [far, best] = [p, d];
  });
  if (far) return far.data.lightYears * YEAR;
  const earth = ctx.planets.find((p) => p.data.name === "earth");
  const km = distanceKm(pos, earth.mesh.position, ctx.pois) - Number(earth.data.radius_km);
  return Math.max(1, km) / C;
}

export function setupRadio(ctx) {
  const world = document.getElementById("world");
  const bar = document.createElement("div");
  bar.id = "explore-bar";
  bar.innerHTML = `<button type="button" id="btn-radio">📡 <span>${t("Allô la Terre ?", "Calling Earth?")}</span></button>`;
  const panel = document.createElement("div");
  panel.id = "radio-panel";
  panel.className = "explore-panel hidden";
  panel.innerHTML = `<p aria-live="polite"></p><div class="radio-track"><i></i><b>📨</b></div><strong></strong>
    <p class="radio-eta"></p><div class="radio-actions">
    <button type="button" class="card-action" data-fast>⏩ ${t("Accélérer", "Fast-forward")}</button>
    <button type="button" class="card-action" data-hide>${t("Masquer", "Hide")}</button></div>`;
  const voyager = document.createElement("div");
  voyager.id = "voyager-panel";
  voyager.className = "explore-panel hidden";
  world.append(bar, panel, voyager);
  const button = bar.querySelector("#btn-radio");
  const [text, big, eta] = [panel.querySelector("p"), panel.querySelector("strong"), panel.querySelector(".radio-eta")];
  const [fill, letter] = [panel.querySelector("i"), panel.querySelector("b")];
  const [fast, actions] = [panel.querySelector("[data-fast]"), panel.querySelector(".radio-actions")];

  let message = null; // le message en route : { sentAt, total, fast }
  let timer = null;
  let closing = null;
  const show = (on) => panel.classList.toggle("hidden", !on);

  // L'horloge du visiteur fait foi : le message avance même si l'onglet est en arrière-plan
  const progress = () => {
    const real = Math.min(1, (Date.now() - message.sentAt) / 1000 / message.total);
    if (!message.fast) return real;
    const k = Math.min(1, (Date.now() - message.fast.at) / 1000 / FAST);
    return Math.max(real, message.fast.from + (1 - message.fast.from) * k);
  };

  const received = () => {
    const { total } = message;
    message = null;
    clearInterval(timer);
    button.classList.remove("active");
    actions.classList.add("hidden");
    big.textContent = `🌍 ${duration(total)}`;
    eta.textContent = "";
    text.textContent = total >= YEAR
      ? t("Voilà le vrai délai avant que la Terre ne le reçoive. Ne reste pas près du téléphone.", "That is how long Earth will really wait for it. Do not wait by the phone.")
      : t("Reçu ! La réponse mettra aussi longtemps à revenir.", "Received! The reply will take just as long to come back.");
    show(true);
    closing = setTimeout(() => show(false), 12000);
  };

  const tick = () => {
    const k = progress();
    // Pendant un jeu ou une scène, la nouvelle attend
    if (k >= 1 && !document.body.classList.contains("scripted")) return received();
    fill.style.width = letter.style.left = `${k * 100}%`;
    big.textContent = `${duration(message.total * k)} / ${duration(message.total)}`;
    eta.textContent = `${formatKm(message.total * k * C)} ${t("parcourus · arrivée", "covered · arrives")} ${message.eta}`;
  };

  const send = () => {
    clearTimeout(closing);
    const total = lightTime(ctx);
    const sentAt = Date.now();
    message = { sentAt, total, eta: arrival(sentAt, total), fast: null };
    text.textContent = total < 10
      ? t("Message envoyé à la vitesse de la lumière, en temps réel.", "Message sent at the speed of light, in real time.")
      : t("Message parti à la vitesse de la lumière, en temps réel. C'est long, c'est l'espace : continue ton voyage !", "Message sent at the speed of light, in real time. Space is big: keep flying!");
    button.classList.add("active");
    actions.classList.toggle("hidden", total < 10);
    fast.disabled = false;
    show(true);
    tick();
    if (message) timer = setInterval(tick, 50);
  };

  button.addEventListener("click", () => {
    if (message) return show(panel.classList.contains("hidden"));
    if (panel.classList.contains("hidden")) return send();
    clearTimeout(closing);
    show(false);
  });
  fast.addEventListener("click", () => {
    if (!message || message.fast) return;
    message.fast = { from: progress(), at: Date.now() };
    fast.disabled = true;
    text.textContent = t("Affichage accéléré.", "Fast-forwarded.");
  });
  panel.querySelector("[data-hide]").addEventListener("click", () => show(false));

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
