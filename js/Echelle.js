// Une seule règle de distance pour tout ce qui est au-delà du système solaire.
// Le système solaire suit une racine carrée (voir main.js) ; au-delà d'un jour-lumière
// (Voyager 1, environ 33 000 unités, là où les deux règles se rejoignent), l'échelle
// devient logarithmique : chaque fois que la distance décuple, on avance d'un même pas.
const JOUR_LUMIERE_AL = 1 / 365.25;
const RAYON_JOUR_LUMIERE = 33000;
const PAS_PAR_DECADE = 8440;

/** Rayon en unités de la scène pour une distance en années-lumière. */
export function rayonProfond(al) {
  return RAYON_JOUR_LUMIERE + Math.max(0, Math.log10(al / JOUR_LUMIERE_AL)) * PAS_PAR_DECADE;
}
