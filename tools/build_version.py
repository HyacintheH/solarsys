#!/usr/bin/env python3
"""Lancé par Netlify seulement (il modifie index.html, ne pas valider le résultat).

Copie js/ dans v/<empreinte>/js/ et y fait pointer le simulateur : les navigateurs peuvent garder
le code un an, et une modification change l'adresse. Annonce aussi tous les modules d'avance,
pour qu'ils arrivent ensemble au lieu d'être découverts de fichier en fichier."""
import hashlib
import json
import pathlib
import re
import shutil

IMPORT = re.compile(r"""^(?:import|export)\b(?:[^;"'=]*\bfrom)?\s*["']([^"']+)["']""", re.M)
MAIN = '<script type="module" src="js/main.js"></script>'


def modules(entry, imports):
    """Tous les fichiers atteints depuis entry, sans doublon."""
    seen, todo = [], [entry]
    while todo:
        path = todo.pop(0)
        if path in seen:
            continue
        seen.append(path)
        for name in IMPORT.findall(path.read_text(encoding="utf-8")):
            if name.startswith("."):
                target = path.parent / name
            else:
                key = max((k for k in imports if name == k or (k.endswith("/") and name.startswith(k))), key=len)
                target = pathlib.Path(imports[key].lstrip("/") + name[len(key):])
            todo.append(pathlib.Path(*_flat(target.parts)))
    return seen


def _flat(parts):
    out = []
    for part in parts:
        if part == "..":
            out.pop()
        elif part != ".":
            out.append(part)
    return out


def main():
    code = sorted(pathlib.Path("js").glob("*.js"))
    version = hashlib.sha256(b"".join(f.name.encode() + f.read_bytes() for f in code)).hexdigest()[:10]
    shutil.rmtree("v", ignore_errors=True)
    shutil.copytree("js", f"v/{version}/js")
    for page in ("index.html", "en/index.html"):
        path = pathlib.Path(page)
        text = path.read_text(encoding="utf-8")
        assert text.count(MAIN) == 1, f"{page} : script principal introuvable"
        imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', text, re.S)[1])["imports"]
        found = modules(pathlib.Path("js/main.js"), imports)
        links = "".join(f'\t<link rel="modulepreload" href="{"/v/" + version if f.parts[0] == "js" else ""}/{f.as_posix()}">\n'
                        for f in found)
        text = re.sub(r'\t<link rel="modulepreload"[^>]*>\n', "", text)
        text = text.replace("</head>", links + "</head>", 1).replace(MAIN, MAIN.replace("js/main.js", f"/v/{version}/js/main.js"))
        path.write_text(text, encoding="utf-8")
    print(f"Code {version} : {len(found)} modules annoncés")


if __name__ == "__main__":
    main()
