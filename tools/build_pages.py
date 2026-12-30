"""Pages statiques « Découvrir » (decouvrir/ et en/explore/) depuis content/fiches/ et data/.
Appelé par build_blog.py. Une fiche manquante arrête la construction."""
import html, json, re, shutil

import menu
from build_blog import SITE, fail, markdown, write

ROOT = {"fr": "decouvrir", "en": "en/explore"}
NASA = "https://images-assets.nasa.gov/image/{0}/{0}~{1}.jpg"
# Une photo NASA par page : identifiant de la médiathèque et taille disponible.
IMAGES = {
    "mercury": ("PIA14250", "small"), "venus": ("PIA00271", "medium"), "earth": ("PIA00342", "medium"),
    "mars": ("PIA04591", "orig"), "jupiter": ("PIA01370", "small"), "saturn": ("PIA04913", "small"),
    "uranus": ("PIA18182", "medium"), "neptune": ("PIA02210", "small"), "pluto": ("PIA19952", "medium"),
    "voyager-1": ("PIA17462", "medium"), "halley": ("PIA17485", "small"), "trappist-1": ("PIA21422", "medium"),
    "crab-nebula": ("PIA03606", "medium"), "m87-black-hole": ("PIA23122", "medium"),
    "orion-nebula": ("PIA01322", "medium"), "pillars-of-creation": ("GSFC_20171208_Archive_e000842", "medium"),
    "carina-nebula": ("carina_nebula", "medium"), "milky-way-core": ("PIA12348", "medium"),
    "large-magellanic-cloud": ("PIA07137", "medium"), "andromeda": ("PIA15416", "medium"),
    "fornax-a": ("PIA10116", "small"), "deep-field": ("webb_first_deep_field", "medium"),
    "lagrange-l2": None,  # capture du simulateur : pas de photo du point lui-même
    "proxima": None, "kepler-90": None, "hd-100546": None, "ton-618": None,  # pas de photo : l'image de partage du site
}
LOCAL = {"ton-618": "gen/blackhole-ton618.webp"}  # vue d'artiste du site
NASA_URL = "https://science.nasa.gov/"
MORE = {
    **{p: f"{p}/" for p in ("mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune")},
    "pluto": "dwarf-planets/pluto/", "voyager-1": "mission/voyager/", "lagrange-l2": "mission/webb/",
}
TEXT = {
    "fr": {"title": "Découvrir", "intro": "Planètes, nébuleuses, galaxies et curiosités : chaque fiche se visite ensuite en vaisseau.",
           "planets": "Le système solaire", "far": "Plus loin dans l'Univers", "all": "← Toutes les fiches",
           "go": "🚀 Y aller en vaisseau", "credit": "Image : NASA", "more": "Pour aller plus loin", "other": "English"},
    "en": {"title": "Explore", "intro": "Planets, nebulae, galaxies and curiosities: every page can then be visited by spaceship.",
           "planets": "The solar system", "far": "Farther into the universe", "all": "← All pages",
           "go": "🚀 Fly there", "credit": "Image: NASA", "more": "Learn more", "other": "Français"},
}


def ids():
    planets = json.load(open("data/planets.json", encoding="utf-8"))["planets"]
    dests = json.load(open("data/destinations.json", encoding="utf-8"))["destinations"]
    return [p["name"] for p in planets if p["name"] != "sun"], [d["id"] for d in dests]


def load(lang):
    raw = open(f"content/fiches/{lang}.md", encoding="utf-8").read()
    pages = {}
    for chunk in re.split(r"^=== ", raw, flags=re.M)[1:]:
        key, slug, name, description, body = chunk.strip().split("\n", 4)
        pages[key] = {"slug": slug.split(": ", 1)[1], "name": name.split(": ", 1)[1],
                      "description": description.split(": ", 1)[1], "body": body.strip()}
    return pages


def page(lang, title, description, path, alternate, image, content):
    t = TEXT[lang]
    other = "en" if lang == "fr" else "fr"
    links = "".join(f'<link rel="alternate" hreflang="{l}" href="{SITE}{p}">'
                    for l, p in sorted({lang: path, other: alternate}.items()))
    esc = html.escape
    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} | SolarSys</title>
<meta name="description" content="{esc(description)}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:image" content="{image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{SITE}{path}">
{links}
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<script src="/js/theme.js"></script>
<link rel="stylesheet" href="/css/page.css">
<script data-goatcounter="https://solarsys.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<main>
{menu.header(lang, 'explore', alternate)}
{content}
{menu.footer(lang)}
</main>
</body>
</html>
"""


def card(path, key, f):
    """Une entrée du sommaire : vignette (photo NASA, sinon image du site) puis texte."""
    link = f"{path}{f['slug']}/"
    if IMAGES[key]:
        src = NASA.format(IMAGES[key][0], "thumb")
    else:
        src = "/img/blog/hd-100546-b.webp" if key == "hd-100546" else f"/img/gen/carnet/{key}.webp"
    return (f'<article class="card"><a class="thumb" href="{link}" tabindex="-1" aria-hidden="true">'
            f'<img src="{src}" alt="" loading="lazy"></a>'
            f'<div><h3><a href="{link}">{html.escape(f["name"])}</a></h3>'
            f'<p>{html.escape(f["description"])}</p></div></article>')


def build():
    """Écrit les pages et renvoie leurs adresses pour le sitemap."""
    planets, far = ids()
    data = {lang: load(lang) for lang in ROOT}
    for lang, pages in data.items():
        missing = set(planets + far) - set(pages)
        if missing or set(planets + far) - set(IMAGES):
            fail(f"fiches {lang} : manquantes {sorted(missing | (set(planets + far) - set(IMAGES)))}")
        shutil.rmtree(ROOT[lang], ignore_errors=True)
    urls = []
    for lang, pages in data.items():
        t, other = TEXT[lang], "en" if lang == "fr" else "fr"
        home = "/en/" if lang == "en" else "/"
        for key in planets + far:
            f = pages[key]
            path = f"/{ROOT[lang]}/{f['slug']}/"
            image = NASA.format(*IMAGES[key]) if IMAGES[key] else SITE + "/img/" + LOCAL.get(key, "share.jpg")
            group = planets if key in planets else far
            i = group.index(key)
            near = "".join(f'<li><a href="/{ROOT[lang]}/{pages[k]["slug"]}/">{html.escape(pages[k]["name"])}</a></li>'
                           for k in (group[i - 1], group[(i + 1) % len(group)]))
            content = (f'<p><a href="/{ROOT[lang]}/">{t["all"]}</a></p><h1>{html.escape(f["name"])}</h1>'
                       f'<figure><img src="{image}" alt="{html.escape(f["name"])}"><figcaption>{t["credit"] if IMAGES[key] else "SolarSys"}</figcaption></figure>\n'
                       f'{markdown(f["body"])}\n<p><a class="cta" href="{home}?goto={key}">{t["go"]}</a></p>'
                       f'<ul>{near}</ul>')
            if key in MORE:
                content += f'<p class="source">{t["more"]} : <a href="{NASA_URL}{MORE[key]}" rel="noopener">NASA Science</a></p>'
            write(f".{path}index.html", page(lang, f["name"], f["description"], path,
                                             f"/{ROOT[other]}/{data[other][key]['slug']}/", image, content))
            urls.append(path)
        path = f"/{ROOT[lang]}/"
        sections = "".join(
            f"<section><h2>{t[title]}</h2>" + "".join(card(path, k, pages[k]) for k in group) + "</section>"
            for title, group in (("planets", planets), ("far", far)))
        write(f".{path}index.html", page(lang, t["title"], t["intro"], path, f"/{ROOT[other]}/",
                                         f"{SITE}/img/share.jpg", f"<h1>{t['title']}</h1><p>{t['intro']}</p>{sections}"))
        urls.append(path)
    return urls
