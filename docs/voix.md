# Voix des voyages commentés (Google AI Studio)

Textes : `docs/voix.json`, clé `<langue>/<voyage>-<arrêt>`, identiques aux sous-titres de `data/voyages.json`. Modifier un texte demande de refaire sa voix.

Dans AI Studio, « Generate speech » (Gemini 3.8 Flash TTS), une seule voix : **Lumi**, dans les deux langues. Consigne de style, à garder mot pour mot :

- Français : « Narrateur de documentaire, chaleureux et posé, qui s'émerveille sans en faire trop. Accent français de France. »
- Anglais : « Warm, calm documentary narrator, quietly amazed, never overdone. British English accent. »

En français, Jupiter (« Hugo - Deep French Storyteller ») et Kuiper (« Lucie - Support Agent ») sont enregistrés avec ElevenLabs, modèle à garder identique par voyage : une voix par voyage, jamais deux dans le même. L'offre gratuite d'ElevenLabs impose de le citer et exclut tout usage commercial.

La version gratuite de Google AI Studio s'arrête après une vingtaine de générations par jour.

Conversion : `ffmpeg -i voix.wav -af loudnorm=I=-18:TP=-2:LRA=9 -ar 24000 -ac 1 -b:a 48k audio/voyages/<langue>/<voyage>-<arrêt>.mp3`

Quand **tous** les fichiers d'un voyage sont là dans une langue, ajouter le voyage à `"voix"` dans data/voyages.json. Avant cela, le navigateur lit les textes lui-même : la voix ne change jamais en cours de route.

| Voyage | Français | Anglais |
|---|---|---|
| Planètes | complet | départ et Mercure faits |
| Saturne | complet | à faire |
| Jupiter | complet (ElevenLabs, voix « Hugo ») | à faire |
| Kuiper | complet (ElevenLabs, voix « Lucie ») | à faire |
