# Voix des voyages commentés (Google AI Studio)

Dans AI Studio, « Generate speech », une seule voix. Garder la même voix et la même consigne pour les deux fichiers d'une langue.

Consigne proposée : « Narrateur de documentaire, chaleureux et posé, qui s'émerveille sans en faire trop. » En anglais : « Warm, calm documentary narrator, quietly amazed. »

Convertir en MP3 mono 48 kbit/s (`ffmpeg -i voix.wav -ac 1 -b:a 48k fichier.mp3`), puis ajouter la langue à `"voix"` dans data/voyages.json (`["fr", "en"]`).

## audio/voyages/fr/encelade-depart.mp3

Bienvenue à bord. Le pilote automatique prend les commandes : installez-vous, il n'y a rien à faire. Devant nous, Saturne et ses anneaux, faits d'innombrables morceaux de glace. Notre destination est une petite lune blanche, qui tourne bien au-delà des anneaux principaux : Encelade.

## audio/voyages/fr/encelade-arret.mp3

Voici Encelade. Elle mesure à peine cinq cents kilomètres de large. Sa glace est si propre qu'elle renvoie presque toute la lumière du Soleil : c'est l'un des astres les plus brillants du système solaire. Il y fait environ moins deux cents degrés. Descendons vers le pôle Sud. Quatre longues fractures, surnommées les « rayures de tigre », entaillent la surface sur plus de cent kilomètres. Passons maintenant à contre-jour. Des geysers jaillissent de ces fractures : de la vapeur d'eau et des grains de glace, découverts par la sonde Cassini en 2005. Sous la croûte se cache un océan d'eau salée qui fait le tour de la lune. En traversant les panaches, Cassini y a détecté des sels, des molécules organiques et de l'hydrogène. Encelade ne prouve pas que la vie existe ailleurs, mais c'est l'un des meilleurs endroits pour la chercher. Une partie de la glace projetée ne retombe pas : elle nourrit l'anneau E de Saturne.

## audio/voyages/en/encelade-depart.mp3

Welcome aboard. The autopilot has the controls: sit back, there is nothing to do. Ahead of us lie Saturn and its rings, made of countless pieces of ice. Our destination is a small white moon, orbiting well beyond the main rings: Enceladus.

## audio/voyages/en/encelade-arret.mp3

This is Enceladus. It is barely five hundred kilometres across. Its ice is so clean that it reflects almost all the sunlight that reaches it: it is one of the brightest worlds in the Solar System. The temperature is around minus two hundred degrees Celsius. Let us head down towards the south pole. Four long fractures, nicknamed the tiger stripes, cut across the surface for more than a hundred kilometres. Now let us look towards the Sun. Geysers burst from these fractures: water vapour and grains of ice, discovered by the Cassini probe in 2005. Beneath the crust lies a salty ocean that wraps around the whole moon. Flying through the plumes, Cassini detected salts, organic molecules and hydrogen. Enceladus does not prove that life exists elsewhere, but it is one of the best places to look for it. Some of the ice thrown out never falls back: it feeds Saturn's E ring.
