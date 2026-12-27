#!/usr/bin/env python3
"""Génère en/index.html à partir de index.html. Échoue si un texte attendu a disparu."""
import os

PAIRS = [
    ("🔊 Décoller avec le son", "🔊 Lift off with sound"),
    (">Sans le son<", ">Without sound<"),
    ('<a id="btn-blog" href="blog/">', '<a id="btn-blog" href="en/blog/">'),
    ("SolarSys, le système solaire aux commandes d'un vaisseau", 'SolarSys, fly a spaceship through the solar system'),
    ('Décollez de Normandie et explorez planètes, nébuleuses et galaxies dans votre navigateur.', 'Lift off from Normandy and explore planets, nebulae and galaxies in your browser.'),
    ('<meta property="og:url" content="https://solarsys.netlify.app/">', '<meta property="og:url" content="https://solarsys.netlify.app/en/">'),
    ('<link rel="canonical" href="https://solarsys.netlify.app/">', '<link rel="canonical" href="https://solarsys.netlify.app/en/">'),
    ('<html lang="fr">', '<html lang="en">'),
    ('<meta charset="UTF-8">', '<meta charset="UTF-8">\n\t<base href="/">'),
    ('SolarSys | Vaisseau Spatial &amp; Observatoire 3D (Roman, JWST, Hubble)', 'SolarSys | Spaceship &amp; 3D Observatory (Roman, JWST, Hubble)'),
    ('Pilotez un vaisseau spatial hors du système solaire pour explorer les nébuleuses, galaxies et champs profonds photographiés par Nancy Grace Roman, James Webb et Hubble.', 'Fly a spaceship beyond the solar system and explore the nebulae, galaxies and deep fields photographed by Nancy Grace Roman, James Webb and Hubble.'),
    ('Navigation spatiale', 'Space navigation'),
    ('NORMANDIE → ESPACE', 'NORMANDY → SPACE'),
    ('SON : ACTIVER', 'SOUND: OFF'),
    ("PASSER L'INTRO ››", 'SKIP INTRO ››'),
    ('PHASE DE VOL', 'FLIGHT PHASE'),
    ('ALLUMAGE MOTEURS · NORMANDIE', 'ENGINE IGNITION · NORMANDY'),
    ('VITESSE', 'SPEED'),
    ('SECTEUR', 'SECTOR'),
    ('SYSTÈME SOLAIRE', 'SOLAR SYSTEM'),
    ('CIBLE', 'TARGET'),
    ("POINT D'INTÉRÊT DÉTECTÉ", 'POINT OF INTEREST DETECTED'),
    ('>Nébuleuse<', '>Nebula<'),
    ('OBSERVER [ENTRÉE]', 'OBSERVE [ENTER]'),
    ('Afficher/Masquer les commandes', 'Show/hide controls'),
    ('? COMMANDES', '? CONTROLS'),
    (' Piloter<', ' Steer<'),
    ('<kbd>Espace</kbd>', '<kbd>Space</kbd>'),
    ('<kbd>Souris</kbd> Orienter', '<kbd>Mouse</kbd> Look'),
    ('<kbd>V</kbd> Caméra', '<kbd>V</kbd> Camera'),
    ('<kbd>Entrée</kbd> Observer', '<kbd>Enter</kbd> Observe'),
    ('NOM PLANÈTE', 'PLANET NAME'),
    ('aria-label="Fermer"', 'aria-label="Close"'),
    ('alt="Planète"', 'alt="Planet"'),
    ('Température moy. : ', 'Avg. temperature: '),
    ('Type : ', 'Type: '),
    ('Rotation : ', 'Rotation: '),
    ('Photos NASA (Hubble / JWST) ↗', 'NASA photos (Hubble / JWST)'),
    ('TEMPS x', 'TIME x'),
    ('href="about.html">À propos</a>', 'href="about.html">About</a>'),
    ('href="releases.html">Nouveautés</a>', 'href="releases.html?lang=en">What\'s new</a>'),
    ('href="en/" hreflang="en">EN</a>', 'href="/" hreflang="fr">FR</a>'),
    ('© Crédits', '© Credits'),
    ('ARCHIVES PUBLIQUES NASA · OBSERVATIONS MULTI-TÉLESCOPES', 'NASA PUBLIC ARCHIVES · MULTI-TELESCOPE OBSERVATIONS'),
    ('Image précédente', 'Previous image'),
    ('Image suivante', 'Next image'),
    ('Observation télescope', 'Telescope observation'),
    ('Source : NASA ↗', 'Source: NASA ↗'),
    ('SolarSys | Espace 3D', 'SolarSys | 3D Space'),
    ('Créé par', 'Created by'),
    ('Développé avec', 'Built with'),
    ('Imagerie publique :', 'Public imagery:'),
    ('Cartes planétaires :', 'Planet maps:'),
    ('(modifiées), et NASA.', '(modified), and NASA.'),
    ("Décors et textures du vaisseau : générés par IA (Gemini). Les photos de l'observatoire sont d'authentiques images NASA.", 'Scenery and ship textures: AI-generated (Gemini). Observatory photos are genuine NASA images.'),
    ('Code sur GitHub', 'Code on GitHub'),
    ('À propos de SolarSys', 'About SolarSys'),
    ('>Me contacter</a>', '>Contact me</a>'),
    ('>Fermer</button>', '>Close</button>'),
]

html = open("index.html", encoding="utf-8").read()
for fr, en in PAIRS:
    if fr not in html:
        raise SystemExit(f"Texte introuvable dans index.html : {fr!r}")
    html = html.replace(fr, en)
os.makedirs("en", exist_ok=True)
open("en/index.html", "w", encoding="utf-8").write(html)
