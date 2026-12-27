# Dessin du cockpit (Gemini Nano Banana)

Format 16:9, la plus haute définition possible. Prompt à coller :

> First-person view from the pilot seat inside a retro-futuristic exploration spaceship cockpit, photorealistic, cinematic, ultra detailed. Brushed gunmetal and dark navy panels, warm amber indicator lights and cyan light strips, worn leather, rivets, cables. Perfectly symmetrical, straight front view.
> The windshield is one large opening filling the upper 64% of the image, framed by two slim struts near the left and right edges and a shallow overhead panel. The whole area seen through the glass must be a flat, solid, pure green #00FF00: no stars, no reflections, no gradient, and no green anywhere else.
> The lower 36% is the dashboard with exactly three large blank dark screens: left screen, a slightly lower center screen, right screen. The screens are empty, flat, very dark blue, with no text, icons or numbers. No people, no hands, no logos, no text anywhere.

Pour remplacer l’image :

1. enregistrer l'image en `art/raw/cockpit.png` ;
2. `python3 tools/cockpit.py art/raw/cockpit.png` ;
3. vérifier que `HAS_ART` vaut `true` dans `js/Cockpit.js` ;
4. caler `.ck-console` et `.ck-screen` (css/cockpit.css) sur les écrans dessinés.
