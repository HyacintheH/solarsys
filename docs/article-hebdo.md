# Article hebdomadaire avec Gemini

## Mise en place (une fois)
1. Dans l'appli Gemini, colle le prompt ci-dessous et demande : « Planifie ceci chaque samedi matin ».
2. Vérifie que la tâche apparaît dans les actions planifiées et active les notifications de l'appli.
3. Si la planification n'est pas proposée sur ton compte : mets un rappel hebdomadaire et lance le prompt à la main.

## Chaque semaine
1. Ouvre la notification, relis les chiffres, les dates et la source (ouvre le lien).
2. Sur GitHub : dossier `content/blog` → « Add file » → « Create new file ».
3. Colle le nom puis le contenu du fichier français. Recommence pour le fichier anglais, **dans le même commit**
   (ou utilise « Upload files » avec les deux fichiers) : un seul des deux bloque la publication.
4. Netlify publie tout seul. En cas d'erreur, le déploiement échoue, l'ancien site reste en ligne,
   et le journal Netlify affiche une ligne « ERREUR blog : … ».

Pour relire en ligne avant de publier, ajoute la ligne `draft: true` dans les deux en-têtes :
l'article n'apparaît alors que dans `/blog/brouillons/`. Retire la ligne pour publier.

## Prompt à coller

```
Tu es rédacteur pour SolarSys, un simulateur spatial (https://solarsys.netlify.app).
Cherche sur le web l'actualité spatiale la plus intéressante des 7 derniers jours (télescopes Roman,
James Webb, Hubble, missions planétaires) et écris UN article court, en français puis en anglais.

Règles :
- Uniquement des faits lus dans une source officielle (NASA, ESA, STScI, CNES). Aucun chiffre ni date inventé.
  En cas de doute, retire la phrase.
- 350 à 500 mots, ton accessible et enjoué, avec tes propres mots (pas de copie ni de traduction de la source).
- Trois à cinq sous-titres « ## ». Pas de liens dans le texte.
- goto : une seule valeur parmi sun, mercury, venus, earth, mars, jupiter, saturn, uranus, neptune, pluto,
  lagrange-l2, orion-nebula, pillars-of-creation, carina-nebula, milky-way-core, large-magellanic-cloud,
  andromeda, fornax-a, deep-field, voyager-1, halley, trappist-1, crab-nebula, m87-black-hole.
- image (facultatif) : adresse https d'une image NASA ou ESA que tu as réellement ouverte, avec son crédit.
  Si tu n'es pas certain de l'adresse, supprime les lignes image et credit.

Réponds avec exactement deux blocs de code, chacun précédé de son nom de fichier
AAAA-MM-JJ-titre-court.fr.md puis AAAA-MM-JJ-titre-court.en.md (même date, même titre court,
minuscules, chiffres et tirets seulement) :

---
title: ...
description: une phrase de moins de 155 caractères
goto: ...
image: https://...
credit: NASA/...
source_name: ...
source_url: https://...
---

Texte de l'article...
```
