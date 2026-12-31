# À faire

Manques repérés dans le simulateur, par exemple en écrivant un article.

- [ ] Mars : montrer le rover Curiosity, le cratère Gale et le mont Sharp (article du 2026-12-31). Penser au tampon du carnet de vol (voir AGENTS.md) et ajouter ensuite le lien dans l'article.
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

### Étape 1 : prototype complet sur Encelade (décide de la suite)
- [x] `js/Voyage.js` : départ, croisière, arrêt ; trajet lu dans `data/voyages.json`. Essai : `?voyage=encelade` (pas encore de bouton).
- [x] Croisière à durée choisie (32 s), Saturne derrière la lune à l'arrivée.
- [x] Temps ralenti pendant le voyage.
- [ ] Encelade en haute définition : sphère fine, fractures et geysers faits. Reste la mosaïque Cassini (`tools/textures_voyages.py`), puis caler les fractures dessus.
- [ ] Voix FR et EN : sous-titres et musique baissée faits ; générer les 4 fichiers (`docs/voix.md`). En attendant, la voix du navigateur.
- [ ] Diaporama de 5 photos en place ; à vérifier en conditions réelles (serveur de la NASA injoignable pendant les essais).
- [ ] Mesurer la fluidité et le poids, sur ordinateur et sur téléphone. Valider le rendu et la voix avant de continuer.

### Étape 2 : lecteur et commandes
- [ ] Barre du voyage : pause, arrêt précédent / suivant, sous-titres, quitter ; progression visible.
- [ ] Toucher aux commandes met en pause et rend la barre ; un bouton reprend le voyage.
- [ ] Bouton et choix du voyage, utilisables aussi au téléphone, à la manette et dans le cockpit.
- [ ] Respecter le mode « son coupé » : sous-titres seuls, avec un temps de lecture suffisant.
- [ ] Liens directs `?voyage=saturne`, avec un bouton de départ (les navigateurs bloquent le son sans clic).

### Étape 3 : voyage des lunes de Saturne
- [ ] Rendre toutes les lunes visitables (`?goto=titan`), avec fiches FR et EN.
- [ ] Mosaïques haute définition ; en plus : cratère Herschel de Mimas, falaises de Dioné, deux faces et crête de Japet.
- [ ] Titan : atmosphère orange épaisse, couche de brume détachée.
- [ ] Anneaux : grain et blocs de glace à l'approche, ombre des anneaux sur Saturne.

### Étape 4 : voyage des lunes de Jupiter
- [ ] Jupiter de près : bandes en mouvement et Grande Tache rouge détaillée.
- [ ] Io : volcans actifs et panaches. Europe : fractures et reflet de la glace. Ganymède et Callisto : relief des cratères.

### Étape 5 : voyage des planètes
- [ ] Relire chaque planète de près et améliorer d'abord Mercure, Vénus, Uranus et Neptune (cartes 2048).
- [ ] Mars : relief de Valles Marineris et d'Olympus Mons ; y placer Curiosity (voir plus haut).

### Étape 6 : voyage de la ceinture de Kuiper
- [ ] Pluton et Charon d'après New Horizons : plaine Spoutnik, brume bleue, calotte rouge de Charon.
- [ ] Créer Hauméa (ovoïde, anneau), Makémaké, Éris et Arrokoth (deux lobes) à leur vraie place.
- [ ] Dire que la ceinture est presque vide : quelques objets proches, pas de champ d'astéroïdes de cinéma.

### Textes et voix (27 arrêts, une minute environ chacun)
- [ ] Écrire les 27 textes en français, vérifier chaque chiffre, puis adapter en anglais.
- [ ] Choisir une voix par langue et noter la consigne de ton, pour pouvoir refaire un arrêt à l'identique.
- [ ] Un fichier par arrêt et par langue : `audio/voyages/<lang>/<arrêt>.mp3` (mono, 48 kbit/s : environ 10 Mo par langue pour l'ensemble).
- [ ] Réécouter les noms propres (Encelade, Makémaké, Arrokoth…).

### À chaque étape
- [ ] Tour des boutons, aide, réglages, notes de version, fiches « Découvrir », cache hors ligne.
- [ ] Carnet de vol : un tampon par voyage, soit 4 pour 3 places libres ; prévoir une nouvelle page.
