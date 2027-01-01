// Menu des pages écrites à la main (about.html, releases.html) : même contenu que tools/menu.py.
const EN = {
  sim: ["/en/", "Simulator"], tours: ["/en/?voyage", "Tours"], blog: ["/en/blog/", "Blog"], explore: ["/en/explore/", "Explore"],
  releases: ["/releases.html?lang=en", "Release notes"], about: ["/about.html?lang=en", "About"],
};

// ?lang= d'abord, sinon la langue de la page d'où l'on vient
const asked = new URLSearchParams(location.search).get("lang");
const fromEnglish = document.referrer.startsWith(`${location.origin}/en/`);
export const lang = asked === "en" || (!asked && fromEnglish) ? "en" : "fr";

document.documentElement.lang = lang;
const toggle = document.querySelector(".menu .lang");
toggle.href = `${location.pathname}?lang=${lang === "fr" ? "en" : "fr"}`;
if (lang === "en") {
  toggle.textContent = "Français";
  toggle.hreflang = "fr";
  for (const link of document.querySelectorAll(".menu a[data-key]")) {
    const [href, text] = EN[link.dataset.key];
    link.href = href;
    link.querySelector("span").textContent = text;
  }
  const theme = document.querySelector(".menu .theme");
  theme.title = theme.ariaLabel = "Light or dark mode";
  const label = document.querySelector("footer.reseaux span");
  if (label) label.textContent = "Follow SolarSys";
}
// Pages bilingues : on ne garde que la section de la langue choisie
for (const section of document.querySelectorAll("section[lang]")) section.hidden = section.lang !== lang;
