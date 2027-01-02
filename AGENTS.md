# Règles pour les agents

- Site statique, modules ES, Three.js 0.160 (copié dans vendor/) via importmap : pas de bundler, pas de framework.
- Ne jamais pousser ni fusionner sur `master` sans accord.
- Toute texture de `img/gen/` chargée par le site garde un repli (ancienne image ou canvas).
- Textures de couleur en SRGBColorSpace ; bump, roughness, alpha et masques en NoColorSpace.
- Commentaires et interface en français.
- Ne pas affirmer qu'un rendu est bon sans l'avoir vu.
- `img/gen/` est généré : `python3 tools/textures.py` (sources dans `art/raw/`, non versionnées).
- Chargement progressif : rien ne se télécharge au démarrage sans être visible au démarrage. Le reste passe par `later()` (à la file, js/TextureLibrary.js), par `poi.load()`, ou par `nearTargets` / `detailTargets` (js/Planet.class.js), déclenchés quand on vise l'astre ou qu'on s'en approche.
- Cache : images et sons gardés une semaine par les navigateurs (netlify.toml). Pour qu'une image modifiée se voie tout de suite, changer son nom. Le code est versionné par `tools/build_version.py`, lancé par Netlify ; ne pas valider son résultat.
- Fluidité : ne pas écrire dans la page ni lire `clientWidth` à chaque image (`write`, `display` et `view` dans js/main.js), pas de matériau à `transmission` (toute la scène serait dessinée deux fois). La finesse s'adapte seule (js/Qualite.js).
- KTX2 essayé le 2026-12-31 et écarté : à qualité comparable, 1,5 à 15 fois plus lourd que le WebP à télécharger. Les cartes des planètes sont décodées hors du fil principal (`decodeAside`).
- Hors ligne : sw.js et js/HorsLigne.js, actifs seulement sur le site construit. Un nouveau dossier d'images utilisé par le simulateur s'ajoute à `offline()` dans tools/build_version.py.
- Démarrage : `init()` (js/main.js) rend la main entre ses étapes (`pause`) et compile les effets en parallèle (`warmUp`, js/Souffle.js). Tout calcul long au démarrage se découpe de même : sous Windows, il figeait l'accueil 8 s.
- Accueil : visible sans attendre le code (script en ligne dans index.html, `window.boot`), sur une image de la scène relayée en fondu. Si le décor du décollage change, refaire les images : `tools/accueil.js`. Un bouton cliqué trop tôt est repris par `takeOver()` (js/LaunchSequence.js).
- Lancer ensuite `python3 tools/optimize.py` (versions légères). Les cartes 4K ne sont chargées qu'à l'approche.
- Puis `python3 tools/build_mobile_images.py` (demi-tailles de img/gen/sm/ pour téléphones ; liste HAS_SMALL dans js/TextureLibrary.js).
- Après toute modification de index.html : `python3 tools/build_en.py`. Textes JS : `t("fr", "en")` ; fiches anglaises : data/i18n-en.json.
- Les textes (paragraphes, fiches, descriptions) sont toujours justifiés.
- Blog : deux fichiers `content/blog/AAAA-MM-JJ-titre.{fr,en}.md` ; `draft: true` les garde hors de la liste publique (voir /blog/brouillons/). Netlify lance tools/build_blog.py.
- Arrivée directe, sans le décollage : `?goto=<id destination ou nom de planète>` (`trappist-1:e` pour une exoplanète), `?skip=1` en orbite terrestre, `?galaxy=dune`. C'est aussi le format des liens partagés (js/Share.js).
- Téléphone (`body.compact`) : js/Poche.js et css/poche.css. Un nouvel outil va dans `#explore-bar`, que le tiroir « Plus » accueille ; lui donner un `<span>` de texte, une icône `--dessin` dans poche.css et son étape dans POCKET_STEPS (js/Tour.js). Rien de nouveau posé directement sur l'écran de vol.
- Tout nouveau bouton a son étape dans la visite guidée (STEPS dans js/Tour.js). Toute commande ajoutée ou modifiée met à jour la visite guidée, l'aide de index.html et les réglages ; les lettres affichées viennent de `touche()` (js/Clavier.js). Les commandes de pilotage passent aussi par `ship.axes` (manette, js/Gamepad.js).
- Échelle unique, tailles comme distances : 1 unité = 20 km (js/Echelle.js). Pas de taille ni de distance exagérée dans un système planétaire ; au-delà d'un jour-lumière, placement logarithmique mais distances affichées vraies.
- Exception : Didymos et Dimorphos (js/Didymos.js, catégorie `asteroid`), à leur vraie place mais agrandis sur place (`kmPerUnit` : 1 unité = 3 m), sinon le vaisseau les cacherait. Les distances affichées restent vraies (`zoneLocale`, js/Echelle.js) ; l'agrandissement est annoncé au visiteur.
- Les coordonnées sont énormes : dans un shader, passer par `modelViewMatrix` (jamais `viewMatrix * modelMatrix`), et ne pas mettre de positions absolues dans un tampon de sommets.
- Carnet de vol (js/Carnet.js) : à chaque nouveauté visitable ou jouable, ajouter dans la même PR son tampon (id dans PLACES ou EXTRAS, image img/gen/carnet/<id>.webp, voir tools/build_stamps.py) et créer les autres icônes nécessaires. 2 places libres sur la deuxième double page ; la troisième (STARS) est pleine.
- Étoiles : volet « Étoiles » du menu piloté par `starTypes` (data/destinations.json) ; un système marqué `"menu": "stars"` n'apparaît que là. `?goto=sirius:star` mène à l'étoile centrale, `?goto=sirius:B` à une compagne. Rendu dans js/Star.js (`surface`, `extreme`), images dans `img/etoiles/<id>.webp` (captures du simulateur, 960 × 640).
- Dans un article de blog, `@ sirius:B | Visiter Sirius B` sur une ligne seule ajoute l'image du lieu et un lien vers le simulateur ; `###` fait un sous-titre.
- Voyages commentés : parcours, textes, points de vue et photos dans data/voyages.json, lecteur dans js/Voyage.js, décors dans js/Decors.js, mondes lointains dans js/Kuiper.js, trajets et caméra dans js/Trajet.js, hublot et vaisseau dans js/Croisiere.js, blocs de glace des anneaux dans js/Glaces.js (vol libre : js/VolAnneaux.js), Vénus (nuages, vue radar) dans js/Venus.js, rochers de Kuiper dans js/Rochers.js et leurs collisions dans js/Collision.js (densité de spectacle ; aucun rocher ne touche un astre), relief partagé dans js/Relief.js (tools/relief_kuiper.py). Un texte modifié doit l'être aussi dans docs/voix.json, et sa voix refaite (docs/voix.md). Un monde jamais photographié porte la mention « vue d'artiste ».
- Survol de Mars (`?survol`, `?survol=curiosity`) : scène à part, en mètres, chargée à la demande. js/SurvolMars.js (pilotage, descente, rencontres, interface), js/TerrainMars.js (tuiles, ciel, ombres), js/ReliefMars.js (altitude en tout point : vraie carte + détail inventé), js/TuileMars.js (ouvrier), js/EffetsMars.js, js/RobotsMars.js (fiches, modèles). Données : data/mars/ (tools/relief_mars.py, source dans la release « donnees »). `uMorph` et PRES vont ensemble : sinon des fentes entre tuiles. Un nouveau robot a son tampon, son image img/survol/<id>.webp et sa place dans MARTIANS (js/Carnet.js). Dans un article : `@ survol:curiosity | texte`.
- Objets en volume : moteur js/VolumeCore.js ; nébuleuses dans js/NebulaVolume.js, galaxies, trou noir et comète dans js/SkyVolumes.js. Données des nébuleuses : `python3 tools/nebula_relief.py`. `?nebula=high|light|off` force une qualité et coupe l'adaptation.

## Fiches « Découvrir »
Textes dans `content/fiches/{fr,en}.md`, générés par `tools/build_pages.py` (appelé par `build_blog.py`). Toute nouvelle destination doit y avoir sa fiche FR et EN et son entrée dans `IMAGES`, sinon la construction échoue.
