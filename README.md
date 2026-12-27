# solarsys

Simulateur interactif du Système solaire en 3D écrit en JavaScript avec Three.js, complété par un vaisseau pilotable, un observatoire d'images NASA/ESA (Hubble, James Webb, Nancy Grace Roman) et un blog d'actualités spatiales optimisé pour le référencement.

Site de démonstration : https://solarsys.netlify.app/

## Structure

- `index.html`, `css/style.css`, `js/` : simulateur 3D (statique, sans dépendance npm).
- `content/blog/` : articles Markdown avec frontmatter YAML.
- `scripts/build-blog.mjs` : générateur statique du blog, du `sitemap.xml` et du `robots.txt`.
- `scripts/generate-daily-post.mjs` : récupération quotidienne d'actualités depuis des flux RSS publics.
- `.github/workflows/daily-space-blog.yml` : publication automatique à 08:00 UTC.

## Ajouter un article manuellement

1. Créer `content/blog/AAAA-MM-JJ-slug-en-minuscules.md` avec le frontmatter suivant :

```yaml
---
title: "Titre accrocheur SEO (50-60 caractères)"
description: "Méta-description claire (140-155 caractères)"
date: "AAAA-MM-JJ"
slug: "slug-en-minuscules"
tags: ["espace", "actualité"]
sources:
  - label: "Nom de la source"
    url: "https://..."
canonical: "/blog/slug-en-minuscules"
---
```

2. Rédiger le corps en Markdown (`##`, `###`, listes, gras, italique, liens, citations).
3. Régénérer les pages et les fichiers SEO :

```bash
node scripts/build-blog.mjs
```

Le générateur produit `blog/index.html`, `blog/<slug>/index.html` (titres, Open Graph, canonical, JSON-LD `BlogPosting`), puis met à jour `sitemap.xml` et `robots.txt`.

## Tester le script RSS en local

```bash
node scripts/generate-daily-post.mjs --dry-run
```

Le mode `--dry-run` affiche le Markdown qui serait généré sans écrire aucun fichier. Le script lit des flux RSS publics (NASA, ESA, Space.com par défaut), évite les doublons par slug et par URL source, et n'écrit un article que si une actualité des 45 derniers jours est inédite.

Variables d'environnement optionnelles :

- `SITE_URL` : URL canonique du site (défaut `https://solarsys.netlify.app`).
- `RSS_FEEDS` : liste de flux RSS séparés par des virgules.
- `LLM_API_KEY` : clé d'un fournisseur compatible OpenAI, **uniquement lue depuis l'environnement** (jamais codée en dur). Sans clé, le script produit un article éditorial à partir du résumé RSS et de la source officielle.
- `LLM_API_URL` et `LLM_MODEL` : endpoint et modèle si un appel LLM est activé.

## Activer l'automatisation et les secrets GitHub

Le workflow `.github/workflows/daily-space-blog.yml` s'exécute chaque jour à 08:00 UTC et peut aussi être lancé manuellement via **Actions → Daily Space Blog → Run workflow**. Il commite et pousse uniquement lorsqu'un nouvel article est créé.

Si vous branchez un LLM plus tard, ajoutez les secrets dans **Settings → Secrets and variables → Actions → New repository secret** : `LLM_API_KEY`, et éventuellement `LLM_API_URL` / `LLM_MODEL`. Aucun secret n'est nécessaire pour le fonctionnement RSS de base.
