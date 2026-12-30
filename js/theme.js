// Mode clair / sombre des pages hors simulateur. Chargé dans <head> pour éviter un flash au chargement.
// Sans choix enregistré, on suit le réglage de l'appareil.
(() => {
  const root = document.documentElement;
  const light = matchMedia("(prefers-color-scheme: light)");
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch {}
  const apply = () => { root.dataset.theme = saved || (light.matches ? "light" : "dark"); };
  apply();
  light.addEventListener("change", apply);
  addEventListener("click", (event) => {
    if (!event.target.closest(".theme")) return;
    saved = root.dataset.theme === "light" ? "dark" : "light";
    try { localStorage.setItem("theme", saved); } catch {}
    apply();
  });
})();
