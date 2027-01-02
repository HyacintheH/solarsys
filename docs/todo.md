# À faire

Manques repérés dans le simulateur, par exemple en écrivant un article.

- [x] Mars : Curiosity, le cratère Gale et le mont Sharp (survol de Mars, version 3.53), article du 2026-12-31 relié.
- [ ] Survol de Mars : sites phares plus fins (carte MOLA à 128 points par degré), robots Viking et Phoenix, éventuellement une voix pour les robots.
- [ ] Survol d'autres astres avec la même technique : la Lune (CGI Moon Kit, ldem_16_uint.tif), Mercure ; Jupiter demande une plongée dans les nuages, autre technique.
- [ ] Mesurer la fluidité du survol sur un vrai ordinateur et un vrai téléphone.
- [x] Astéroïdes : Didymos et sa lune Dimorphos (js/Didymos.js, version 3.52), article du 2027-01-02 relié.
- [ ] Ajouter la sonde Hera près de Didymos, puis ses mini-satellites Juventas et Milani une fois lâchés.
- [ ] Bruitages : les améliorer dans tout le simulateur (moteur, rentrée dans l'atmosphère, vent au ras du sol, voix des robots de Mars, interface).
- [x] Interface moins fouillie sur téléphone : barre du bas, tiroirs, carte du lieu (js/Poche.js, css/poche.css, version 3.54).
- [ ] Espace profond en volume (3.55) : mesurer la fluidité sur un vrai ordinateur et un vrai téléphone. TON 618 garde son image animée ; lui donner le même volume que M87* ?
- [ ] Interface moins fouillie sur ordinateur (barre d'outils du haut, liens, boutons du bas).
- [ ] Téléphone : le lien direct `?goto=hd-100546` laisse le vaisseau à environ 350 années-lumière de l'étoile (déjà le cas avant la 3.54).
- [ ] Search Console : redemander l'indexation de https://solarsys.netlify.app/ et https://solarsys.netlify.app/en/ (nouveaux titres ; échec « Une erreur s'est produite » le 2026-12-31).

## Voyages commentés (guide vocal FR / EN)

Quatre voyages en pilote automatique : le vaisseau part en croisière, une voix raconte, et chaque lieu
intéressant provoque un arrêt avec photos et explications. Nom de travail « Voyages commentés », car
« Visite guidée » (🎓, js/Tour.js) désigne déjà le tour des boutons.

| Voyage | Arrêts |
|---|---|
| Les planètes (8) | Mercure, Vénus, Terre, Mars, Jupiter, Saturne, Uranus, Neptune |
| Les lunes de Saturne (8) | les anneaux, Mimas, Encelade, Téthys, Dioné, Rhéa, Titan, Japet |
| Les lunes de Jupiter (5) | la Grande Tache rouge, Io, Europe, Ganymède, Callisto |
| La ceinture de Kuiper (6) | Pluton, Charon, Hauméa, Makémaké, Arrokoth, Éris (objet épars, au-delà de la ceinture : le dire) |

### Constats de départ (code au 2026-12-31)
- Le cap automatique existe (js/Course.js) : le vaisseau s'oriente et s'arrête seul, mais le pilote doit encore avancer.
- Les lunes ne sont pas des destinations : ni bouton, ni `?goto=`, ni fiche.
- Leurs cartes font 640 × 320 (Io, Europe, Ganymède : 1024 × 512), sur des sphères de 32 segments : trop flou pour un arrêt rapproché. Les planètes sont en 2048 ou 4096.
- À x1, une seconde vaut une heure : Mimas fait le tour de Saturne en 23 s environ, Encelade en 33 s. Le temps doit ralentir pendant les arrêts.
- Kuiper : Pluton et Charon seulement ; le reste est un nuage de points. Hauméa, Makémaké, Éris et Arrokoth sont à créer.
- La galerie interroge l'API de la NASA en direct : trop aléatoire pour un diaporama calé sur une voix.

### Règles
- [ ] Géographie réelle : partir des mosaïques USGS / NASA partout où elles existent. Nano Banana n'invente pas la surface d'un astre cartographié.
- [ ] Nano Banana pour le reste : surfaces des astres jamais vus de près (Hauméa, Makémaké, Éris), grain rapproché, paysages au sol, icônes, tampons. Toute image de lieu ainsi créée porte la mention « Vue d'artiste ».
- [ ] Voix produites une fois dans Google AI Studio et déposées en fichiers : aucune clé API sur le site.
- [ ] Rien ne se télécharge avant le départ d'un voyage ; ensuite, seulement l'arrêt suivant, dans la langue choisie.

### Fait (branche voyage-encelade, PR n° 71)
- Lecteur à plusieurs arrêts (js/Voyage.js), choix par le bouton 🎧, liens `?voyage=saturne` et `?voyage=saturne:titan`.
- Barre : arrêt précédent et suivant, pause, sous-titres, progression cliquable. Clavier : espace, ← →, Échap.
- 27 textes en français et en anglais, 13 cartes haute définition (tools/textures_voyages.py), décors de près (js/Decors.js).
- Hauméa, Makémaké, Éris, Arrokoth et la ceinture d'après ses vraies familles (js/Kuiper.js).
- Tampons du carnet, visite guidée, notes de version, versions pour téléphone.

### Reste
- [ ] Voix : français pour Jupiter et Kuiper, anglais pour les quatre voyages (docs/voix.md). En attendant, voix du navigateur.
- [ ] Écouter les voix françaises, surtout les noms propres (Encelade, Téthys, Japet, Phœbé).
- [ ] Mesurer la fluidité sur un vrai ordinateur et un vrai téléphone.
- [ ] Commandes à la manette, et bouton des voyages dans le cockpit.
- [ ] Toutes les lunes en destinations (`?goto=titan`), avec fiches FR et EN ; de même pour les quatre mondes de Kuiper, visibles seulement pendant le voyage.
- [ ] Ombre des anneaux sur Saturne.
- [x] Mars : Curiosity est au sol (survol de Mars).
