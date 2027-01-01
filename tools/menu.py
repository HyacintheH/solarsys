"""Menu et pied communs aux pages hors simulateur (blog, fiches).
about.html et releases.html en ont une copie en dur, traduite par js/menu.js."""

ITEMS = {
    "fr": [("sim", "/", "rocket", "Simulateur"), ("tours", "/?voyage", "tours", "Visites"), ("blog", "/blog/", "blog", "Blog"),
           ("explore", "/decouvrir/", "explore", "Découvrir"), ("releases", "/releases.html", "releases", "Notes de version"),
           ("about", "/about.html?lang=fr", "about", "À propos")],
    "en": [("sim", "/en/", "rocket", "Simulator"), ("tours", "/en/?voyage", "tours", "Tours"), ("blog", "/en/blog/", "blog", "Blog"),
           ("explore", "/en/explore/", "explore", "Explore"), ("releases", "/releases.html?lang=en", "releases", "Release notes"),
           ("about", "/about.html?lang=en", "about", "About")],
}
SOCIAL = [("youtube", "https://www.youtube.com/@solarsys-simulator", "YouTube"),
          ("instagram", "https://www.instagram.com/solarsys.simulator/", "Instagram"),
          ("linkedin", "https://www.linkedin.com/company/solarsys-simulator/", "LinkedIn")]


def icon(name):
    return f'<svg class="icon" aria-hidden="true"><use href="/img/icons.svg#{name}"/></svg>'


def header(lang, current, other_url):
    other, label = ("en", "English") if lang == "fr" else ("fr", "Français")
    active = ' aria-current="page"'
    links = "".join(f'<a href="{url}"{active if key == current else ""}>{icon(img)}<span>{text}</span></a>'
                    for key, url, img, text in ITEMS[lang])
    mode = "Mode clair ou sombre" if lang == "fr" else "Light or dark mode"
    theme = (f'<button type="button" class="theme" aria-label="{mode}" title="{mode}">'
             f'<span class="sun">{icon("sun")}</span><span class="moon">{icon("moon")}</span></button>')
    return (f'<nav class="menu">{links}<span class="tools">{theme}'
            f'<a class="lang" href="{other_url}" hreflang="{other}">{label}</a></span></nav>')


def footer(lang):
    label = "Suivez SolarSys" if lang == "fr" else "Follow SolarSys"
    links = "".join(f'<a href="{url}" target="_blank" rel="noopener noreferrer" aria-label="{name}" title="{name}">{icon(img)}</a>'
                    for img, url, name in SOCIAL)
    return f'<footer class="reseaux"><span>{label}</span>{links}</footer>'
