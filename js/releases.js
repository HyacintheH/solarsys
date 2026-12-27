// Notes de version : contenu dans data/releases.json (fr et en)
const TEXT = {
  fr: { heading: "Notes de version", back: "← Retour au simulateur", other: "English", locale: "fr-FR" },
  en: { heading: "Release notes", back: "← Back to the simulator", other: "Français", locale: "en-GB" },
};
let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
const releases = await fetch("data/releases.json").then((r) => r.json());

function el(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function render() {
  const t = TEXT[lang];
  document.documentElement.lang = lang;
  document.title = `SolarSys | ${t.heading}`;
  document.getElementById("heading").textContent = t.heading;
  document.getElementById("back").textContent = t.back;
  document.getElementById("lang").textContent = t.other;
  document.getElementById("releases").replaceChildren(
    ...releases.map((release) => {
      const article = document.createElement("article");
      const date = new Date(`${release.date}T12:00:00Z`);
      const list = document.createElement("ul");
      list.append(...release[lang].items.map((item) => el("li", item)));
      article.append(
        el("h2", `${release.version} · ${release[lang].title}`),
        el("time", date.toLocaleDateString(t.locale, { dateStyle: "long" })),
        list
      );
      return article;
    })
  );
}

document.getElementById("lang").addEventListener("click", () => {
  lang = lang === "fr" ? "en" : "fr";
  history.replaceState(null, "", lang === "en" ? "?lang=en" : location.pathname);
  render();
});
render();
