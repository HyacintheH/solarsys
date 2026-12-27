/**
 * Carnet de vol : un tampon par destination visitée, et un diplôme de Commandant
 * quand les seize sont réunis. La progression reste dans le navigateur du visiteur.
 */
import { t, LOCALE, bodyName } from "./i18n.js";

const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
const PLACES = ["voyager-1", "orion-nebula", "pillars-of-creation", "andromeda", "m87-black-hole", "crab-nebula", "trappist-1", "halley"];
const ALL = [...PLANETS, ...PLACES];
const KEY = "solarsys-carnet";
const stampSrc = (id) => `img/gen/carnet/${id}.webp`;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(Object.entries(saved).filter(([id]) => ALL.includes(id)));
  } catch { return {}; }
}

export function setupCarnet(ctx) {
  const stamps = load();
  const button = document.createElement("button");
  button.type = "button";
  button.id = "btn-carnet";
  document.getElementById("explore-bar").appendChild(button);

  const modal = document.createElement("div");
  modal.id = "carnet-modal";
  modal.className = "card-modal hidden";
  const toast = document.createElement("div");
  toast.id = "carnet-toast";
  toast.className = "hidden";
  toast.setAttribute("role", "status");
  document.getElementById("world").append(modal, toast);

  const count = () => Object.keys(stamps).length;
  const refresh = () => {
    button.innerHTML = `📔 <span>${t("Carnet", "Logbook")} ${count()}/${ALL.length}</span><b>${count()}</b>`;
  };
  const nameOf = (id) => (PLANETS.includes(id) ? bodyName(id) : ctx.pois.find((p) => p.data.id === id)?.data.name || id);

  const page = (ids) => ids.map((id) => stamps[id]
    ? `<figure class="stamp"><img src="${stampSrc(id)}" alt=""><figcaption>${nameOf(id)}<small>${new Date(stamps[id]).toLocaleDateString(LOCALE)}</small></figcaption></figure>`
    : `<figure class="stamp empty"><i>?</i><figcaption>${nameOf(id)}</figcaption></figure>`).join("");

  const open = () => {
    const done = count() === ALL.length;
    modal.innerHTML = `<div class="card-box carnet-box">
      <h2>${t("Carnet de vol", "Flight logbook")} · ${count()}/${ALL.length}</h2>
      <div class="logbook"><div class="logbook-page">${page(PLANETS)}</div><div class="logbook-page">${page(PLACES)}</div></div>
      <p>${done
        ? t("Carnet complet : te voilà Commandant de SolarSys !", "Logbook complete: you are now a SolarSys Commander!")
        : t("Vole jusqu'à une destination pour obtenir son tampon.", "Fly to a destination to earn its stamp.")}</p>
      <div class="carnet-actions">
        ${done ? `<button type="button" data-action="diploma">${t("Mon diplôme", "My diploma")}</button>` : ""}
        <button type="button" data-action="close">${t("Fermer", "Close")}</button>
      </div>
    </div>`;
    modal.classList.remove("hidden");
  };
  const close = () => modal.classList.add("hidden");

  const diploma = async () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 1500;
    const g = c.getContext("2d");
    g.fillStyle = "#f4ecd8";
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#1d2b4a";
    g.lineWidth = 10;
    g.strokeRect(30, 30, c.width - 60, c.height - 60);
    g.textAlign = "center";
    g.fillStyle = "#1d2b4a";
    g.font = "bold 74px Georgia, serif";
    g.fillText(t("Commandant de SolarSys", "SolarSys Commander"), 600, 170);
    g.font = "34px Georgia, serif";
    g.fillText(t("Les seize destinations du carnet ont été explorées.", "All sixteen logbook destinations have been explored."), 600, 250);
    const images = await Promise.all(ALL.map((id) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = stampSrc(id);
    })));
    g.globalCompositeOperation = "multiply";
    images.forEach((img, i) => g.drawImage(img, 90 + (i % 4) * 260, 310 + Math.floor(i / 4) * 250, 240, 240));
    g.globalCompositeOperation = "source-over";
    g.font = "30px Georgia, serif";
    g.fillText(new Date().toLocaleDateString(LOCALE), 600, 1370);
    g.fillText("solarsys.netlify.app", 600, 1420);
    const link = document.createElement("a");
    link.download = "diplome-commandant-solarsys.png";
    link.href = c.toDataURL("image/png");
    link.click();
  };

  button.addEventListener("click", open);
  modal.addEventListener("click", (e) => {
    const action = e.target.dataset?.action;
    if (e.target === modal || action === "close") close();
    if (action === "diploma") diploma().catch((err) => console.warn("Diplôme indisponible:", err));
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  let hideTimer;
  const award = (id) => {
    stamps[id] = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(stamps)); } catch { /* stockage indisponible : le carnet vit le temps de la visite */ }
    refresh();
    toast.innerHTML = `<img src="${stampSrc(id)}" alt=""><span>${count() === ALL.length
      ? t("Carnet complet ! Va chercher ton diplôme.", "Logbook complete! Go get your diploma.")
      : `${t("Nouveau tampon", "New stamp")} : ${nameOf(id)}`}</span>`;
    toast.classList.remove("hidden");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => toast.classList.add("hidden"), 4000);
  };

  refresh();
  // Deux fois par seconde suffisent ; pendant un saut, on ne fait que passer
  setInterval(() => {
    if (document.hidden || document.body.classList.contains("launching") || ctx.ship?.isWarping || document.body.classList.contains("scripted")) return;
    const here = ctx.position();
    for (const planet of ctx.planets) {
      const id = planet.data.name;
      if (PLANETS.includes(id) && !stamps[id] && here.distanceTo(planet.mesh.position) < Math.max(300, planet.visualRadius * 16)) return award(id);
    }
    for (const poi of ctx.pois) {
      const id = poi.data.id;
      if (PLACES.includes(id) && !stamps[id] && here.distanceTo(poi.mesh.position) < poi.interactionRadius) return award(id);
    }
  }, 500);
}
