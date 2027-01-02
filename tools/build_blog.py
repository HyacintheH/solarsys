#!/usr/bin/env python3
"""Construit le blog (blog/ et en/blog/) depuis content/blog/AAAA-MM-JJ-slug.{fr,en}.md.
Toute erreur arrête la construction : rien n'est publié. Aucune dépendance."""
import datetime, glob, html, json, os, re, shutil, sys, time, urllib.error, urllib.request

import menu

SITE = "https://solarsys.netlify.app"
TEXT = {
    "fr": {"root": "blog", "title": "Actualités spatiales", "all": "← Tous les articles",
           "go": "🚀 Voir dans le simulateur", "credit": "Image", "source": "Source", "other": "English",
           "draft": "Brouillon à relire : non référencé.", "empty": "Les premiers articles arrivent bientôt."},
    "en": {"root": "en/blog", "title": "Space news", "all": "← All articles",
           "go": "🚀 See it in the simulator", "credit": "Image", "source": "Source", "other": "Français",
           "draft": "Draft under review: not indexed.", "empty": "First articles coming soon."},
}


def fail(msg):
    sys.exit(f"ERREUR blog : {msg}")


def targets():
    planets = json.load(open("data/planets.json", encoding="utf-8"))["planets"]
    dests = json.load(open("data/destinations.json", encoding="utf-8"))["destinations"]
    known = {p["name"] for p in planets} | {d["id"] for d in dests}
    for d in dests:  # « trappist-1:e », « sirius:B », et « sirius:star » pour l'étoile elle-même
        if "planets" in d:
            known |= {f"{d['id']}:star"} | {f"{d['id']}:{p['letter']}" for p in d["planets"]}
    return known


def check_image(name, url):
    """Arrête la construction si l'image n'existe pas. Un serveur saturé ou en panne passagère
    (429, 5xx, réseau) ne prouve rien : on réessaie, puis on continue avec un avertissement."""
    for attempt in range(3):
        try:
            urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=20)
            return
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                fail(f"{name} : image introuvable ({error})")
            last = error
        except OSError as error:
            last = error
        if attempt < 2:
            time.sleep(2 * (attempt + 1))
    print(f"ATTENTION blog : {name} : image non vérifiée ({last})")


def parse(path, known):
    name = os.path.basename(path)
    m = re.fullmatch(r"(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.(fr|en)\.md", name)
    if not m:
        fail(f"{name} : nom attendu AAAA-MM-JJ-mon-titre.fr.md ou .en.md")
    date, slug, lang = m.groups()
    datetime.date.fromisoformat(date)
    raw = open(path, encoding="utf-8").read().replace("\r\n", "\n").strip()
    parts = re.fullmatch(r"---\n(.*?)\n---\n(.*)", raw, re.S)
    if not parts:
        fail(f"{name} : en-tête entre deux lignes --- manquant")
    meta = {}
    for line in parts[1].splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.strip()] = value.strip().strip('"')
    for key in ("title", "description", "goto", "source_name", "source_url"):
        if not meta.get(key):
            fail(f"{name} : champ « {key} » manquant")
    for goto in [meta["goto"], *re.findall(r"^@ (\S+) \|", parts[2], re.M)]:
        if goto.startswith("survol:") and os.path.exists(f"img/survol/{goto[7:]}.webp"):
            continue
        if goto not in known:
            fail(f"{name} : goto « {goto} » inconnu. Valeurs : {', '.join(sorted(known))}")
    for key in ("source_url", "image"):
        if meta.get(key) and not meta[key].startswith("https://"):
            fail(f"{name} : « {key} » doit commencer par https://")
    if meta.get("image"):
        if not meta.get("credit"):
            fail(f"{name} : « credit » obligatoire avec une image")
        if meta["image"].startswith(SITE + "/"):  # image du dépôt : pas encore en ligne à cet instant
            if not os.path.exists(meta["image"][len(SITE) + 1:]):
                fail(f"{name} : image absente du dépôt")
        elif os.environ.get("NETLIFY"):
            check_image(name, meta["image"])
    meta.update(date=date, slug=slug, lang=lang, body=parts[2].strip(), draft=meta.get("draft") == "true")
    return meta


def inline(text):
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html.escape(text))
    return re.sub(r"\[([^\]]+)\]\((https://[^)\s]+)\)", r'<a href="\2" rel="noopener">\1</a>', text)


def visit(line, lang):
    """« @ sirius:B | Visiter Sirius B » : l'image du lieu et un lien qui y dépose le vaisseau."""
    goto, label = (part.strip() for part in line[2:].split("|", 1))
    link = f"{'/en/' if lang == 'en' else '/'}?goto={goto}"
    picture = f"img/etoiles/{goto.split(':')[0]}.webp"
    if goto.startswith("survol:"):  # survol de Mars : un site ou un robot (js/SurvolMars.js)
        link, picture = link.replace("goto=survol:", "survol="), f"img/survol/{goto[7:]}.webp"
    image = (f'<a href="{link}" tabindex="-1" aria-hidden="true"><img src="/{picture}" alt="" width="960" height="640" loading="lazy"></a>'
             if os.path.exists(picture) else "")
    return f'<div class="visit">{image}<a class="cta" href="{link}">🚀 {html.escape(label)}</a></div>'


def markdown(body, lang="fr"):
    out = []
    for block in re.split(r"\n\s*\n", body):
        lines = block.strip().split("\n")
        if lines[0].startswith("@ ") and "|" in lines[0]:
            out.append(visit(lines[0], lang))
            continue
        if lines[0].startswith("### "):
            out.append(f"<h3>{inline(lines[0][4:])}</h3>")
            lines = lines[1:]
        elif lines[0].startswith("## "):
            out.append(f"<h2>{inline(lines[0][3:])}</h2>")
            lines = lines[1:]
        if not lines:
            continue
        if all(l.startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{inline(l[2:])}</li>" for l in lines) + "</ul>")
        else:
            out.append(f"<p>{inline(' '.join(lines))}</p>")
    return "\n".join(out)


def ld(*items):
    """Bloc de données structurées (schema.org)."""
    data = json.dumps({"@context": "https://schema.org", "@graph": items}, ensure_ascii=False).replace("</", "<\\/")
    return f'<script type="application/ld+json">{data}</script>'


def breadcrumb(*steps):
    """Fil d'Ariane : couples (nom, chemin)."""
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": name, "item": SITE + path} for i, (name, path) in enumerate(steps, 1)]}


def page(lang, title, description, path, other, content, draft=False, image=None, data=""):
    t = TEXT[lang]
    extra = '<meta name="robots" content="noindex">' if draft else "".join(
        [f'<link rel="canonical" href="{SITE}{path}">', f'<meta property="og:url" content="{SITE}{path}">']
        + [f'<link rel="alternate" hreflang="{l}" href="{SITE}{p}">'
           for l, p in sorted({lang: path, ("en" if lang == "fr" else "fr"): other}.items())])
    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} | SolarSys</title>
<meta name="description" content="{html.escape(description)}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(description)}">
{extra}
<meta property="og:image" content="{html.escape(image or SITE + '/img/share.jpg')}">
<meta name="twitter:card" content="summary_large_image">
{data}
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<script src="/js/theme.js"></script>
<link rel="stylesheet" href="/css/page.css">
<script data-goatcounter="https://solarsys.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<main>
{menu.header(lang, 'blog', other)}
{content}
{menu.footer(lang)}
</main>
</body>
</html>
"""


def thumb(url):
    """Version réduite pour le sommaire, quand la source en propose une."""
    if url.startswith("https://images-assets.nasa.gov/"):
        return re.sub(r"~(orig|large|medium)\.", "~small.", url)
    if url.startswith("https://assets.science.nasa.gov/dynamicimage/"):
        return url.split("?")[0] + "?w=400&h=260&fit=crop"
    return url


def card(root, post):
    link = f"/{root}/{post['slug']}/"
    picture = ""
    if post.get("image"):
        src = post["image"].removeprefix(SITE)
        picture = (f'<a class="thumb" href="{link}" tabindex="-1" aria-hidden="true">'
                   f'<img src="{html.escape(thumb(src))}" alt="" loading="lazy"></a>')
    return (f'<article class="card">{picture}<div><h2><a href="{link}">{html.escape(post["title"])}</a></h2>'
            f'<time datetime="{post["date"]}">{post["date"]}</time><p>{html.escape(post["description"])}</p></div></article>')


def write(path, text):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    open(path, "w", encoding="utf-8").write(text)


def main():
    known = targets()
    posts = [parse(p, known) for p in sorted(glob.glob("content/blog/*.md"))]
    pairs = {}
    for post in posts:
        pairs.setdefault((post["date"], post["slug"]), {})[post["lang"]] = post
    for (date, slug), pair in pairs.items():
        if set(pair) != {"fr", "en"}:
            fail(f"{date}-{slug} : il faut les deux fichiers .fr.md et .en.md")
    for t in TEXT.values():
        shutil.rmtree(t["root"], ignore_errors=True)
    for lang, t in TEXT.items():
        other_lang = "en" if lang == "fr" else "fr"
        ordered = [pairs[k][lang] for k in sorted(pairs, reverse=True)]
        for post in ordered:
            path = f"/{t['root']}/{post['slug']}/"
            sim = f"{'/en/' if lang == 'en' else '/'}?goto={post['goto']}"
            figure = ""
            if post.get("image"):
                figure = (f'<figure><img src="{html.escape(post["image"])}" alt="" loading="lazy">'
                          f'<figcaption>{t["credit"]} : {html.escape(post["credit"])}</figcaption></figure>')
            note = f'<p class="draft">{t["draft"]}</p>' if post["draft"] else ""
            content = (f'<p><a href="/{t["root"]}/">{t["all"]}</a></p>{note}<h1>{html.escape(post["title"])}</h1>'
                       f'<time datetime="{post["date"]}">{post["date"]}</time>{figure}\n{markdown(post["body"], lang)}\n'
                       f'<p><a class="cta" href="{sim}">{t["go"]}</a></p>'
                       f'<p class="source">{t["source"]} : <a href="{html.escape(post["source_url"])}" rel="noopener">{html.escape(post["source_name"])}</a></p>')
            data = "" if post["draft"] else ld(
                {"@type": "BlogPosting", "headline": post["title"], "description": post["description"],
                 "datePublished": post["date"], "inLanguage": lang, "url": SITE + path, "mainEntityOfPage": SITE + path,
                 "image": post.get("image") or SITE + "/img/share.jpg",
                 "author": {"@type": "Organization", "name": "SolarSys", "url": SITE + "/"}},
                breadcrumb(("SolarSys", "/en/" if lang == "en" else "/"), (t["title"], f"/{t['root']}/"), (post["title"], path)))
            write(f".{path}index.html", page(lang, post["title"], post["description"], path,
                                             f"/{TEXT[other_lang]['root']}/{post['slug']}/", content, post["draft"], post.get("image"), data))
        for draft, folder in ((False, ""), (True, "brouillons/")):
            items = "".join(card(t["root"], p) for p in ordered if p["draft"] == draft) or f'<p>{t["empty"]}</p>'
            path = f"/{t['root']}/{folder}"
            write(f".{path}index.html", page(lang, t["title"], t["title"], path,
                                             f"/{TEXT[other_lang]['root']}/{folder}", f"<h1>{t['title']}</h1>{items}", draft))
    urls = ["/", "/en/", "/about.html", "/releases.html"]
    published = [k for k in sorted(pairs) if not any(p["draft"] for p in pairs[k].values())]
    if published:
        urls += ["/blog/", "/en/blog/"]
        urls += [f"/{t['root']}/{slug}/" for _, slug in published for t in TEXT.values()]
    import build_pages
    urls += build_pages.build([p for p in posts if not p["draft"] and (p["date"], p["slug"]) in published])
    # lastmod seulement là où la date est certaine : les articles
    dates = {f"/{t['root']}/{slug}/": date for date, slug in published for t in TEXT.values()}
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + "".join(f"<url><loc>{SITE}{u}</loc>" + (f"<lastmod>{dates[u]}</lastmod>" if u in dates else "") + "</url>\n" for u in urls) + "</urlset>\n")
    print(f"Blog : {len(pairs)} article(s)")


if __name__ == "__main__":
    sys.modules["build_blog"] = sys.modules[__name__]
    main()
