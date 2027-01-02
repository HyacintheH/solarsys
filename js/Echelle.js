/**
 * L'échelle du simulateur : 1 unité = 20 km, pour les tailles comme pour les distances.
 * Tout le système solaire, jusqu'à Voyager 1 (un jour-lumière), est à cette échelle exacte.
 * Au-delà, les nombres deviennent trop grands pour les calculs : l'espace entre les étoiles
 * est rangé sur une échelle logarithmique, mais les distances affichées restent les vraies.
 */
import * as THREE from "three";
import { t, LOCALE } from "./i18n.js";

export const KM_PAR_UNITE = 20;
export const UA_KM = 149597871;
export const AL_KM = 9.4607e12;
export const C_KM_S = 299792;
export const UA = UA_KM / KM_PAR_UNITE;

const JOUR_LUMIERE_AL = 1 / 365.25;
const RAYON_JOUR_LUMIERE = (JOUR_LUMIERE_AL * AL_KM) / KM_PAR_UNITE;
const PAS_PAR_DECADE = 3e8;

export const enUnites = (km) => km / KM_PAR_UNITE;

/** Rayon en unités de la scène pour une distance en années-lumière. */
export function rayonProfond(al) {
  return RAYON_JOUR_LUMIERE + Math.max(0, Math.log10(al / JOUR_LUMIERE_AL)) * PAS_PAR_DECADE;
}

/** Vraie distance au Soleil, en km, d'un point de la scène. */
function kmReels(rayon) {
  if (rayon <= RAYON_JOUR_LUMIERE) return rayon * KM_PAR_UNITE;
  return JOUR_LUMIERE_AL * AL_KM * 10 ** ((rayon - RAYON_JOUR_LUMIERE) / PAS_PAR_DECADE);
}

/** Direction de la scène pour des coordonnées célestes (ascension droite en heures, déclinaison en degrés). */
export function directionCeleste(ra, dec) {
  const a = (ra * Math.PI) / 12;
  const d = (dec * Math.PI) / 180;
  const e = (23.439 * Math.PI) / 180;
  const x = Math.cos(d) * Math.cos(a);
  const y = Math.cos(d) * Math.sin(a);
  const z = Math.sin(d);
  // Repère de l'écliptique : le nord vers le haut, les longitudes dans le sens des orbites
  return new THREE.Vector3(x, z * Math.cos(e) - y * Math.sin(e), -(y * Math.cos(e) + z * Math.sin(e)));
}

/**
 * Est-on chez cette étoile ? HD 100546 est si vaste que sa zone recouvre d'autres destinations :
 * tout près de l'une d'elles, c'est elle qui compte.
 */
const PORTEE_MAX = 270 * UA;
export function chezEtoile(poi, position, pois, portee = 20) {
  const ici = position.distanceTo(poi.mesh.position);
  if (ici > Math.min(poi.data.visualRadius * portee, PORTEE_MAX)) return false;
  return !pois.some((p) => p !== poi && p.data.visualRadius < poi.data.visualRadius
    && position.distanceTo(p.mesh.position) < Math.min(ici, p.data.visualRadius * 20 + 5000));
}

/** L'étoile chez qui on se trouve, s'il y en a une. */
export const etoileDe = (position, pois = []) => pois.find((p) => p.bodies && chezEtoile(p, position, pois));

/** Chez un astre minuscule (Didymos), l'échelle est agrandie : sinon le vaisseau le cacherait. */
const zoneLocale = (position, pois = []) => pois.find((p) => p.local && position.distanceTo(p.mesh.position) < p.data.visualRadius * 12);

/**
 * Combien de km réels représente une unité à cet endroit.
 * Un objet lointain (nébuleuse, galaxie) a sa propre échelle, déduite de sa vraie taille.
 */
export function kmParUnite(position, pois = []) {
  const petit = zoneLocale(position, pois);
  if (petit) return petit.data.kmPerUnit;
  const rayon = position.length();
  if (rayon < RAYON_JOUR_LUMIERE * 0.98) return KM_PAR_UNITE;
  const poi = pois.find((p) => (p.bodies
    ? chezEtoile(p, position, pois, 12)
    : position.distanceTo(p.mesh.position) < p.data.visualRadius * 12 + 5000));
  if (poi) return poi.data.radiusLy ? (poi.data.radiusLy * AL_KM) / poi.data.visualRadius : KM_PAR_UNITE;
  return Math.max(KM_PAR_UNITE, (kmReels(rayon) * Math.LN10) / PAS_PAR_DECADE);
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

/** Vraie distance en km entre deux points de la scène. */
export function distanceKm(a, b, pois) {
  const proche = a.distanceTo(b);
  const petit = zoneLocale(a, pois);
  if (petit && petit === zoneLocale(b, pois)) return proche * petit.data.kmPerUnit;
  if (Math.max(a.length(), b.length()) < RAYON_JOUR_LUMIERE * 1.0001) return proche * KM_PAR_UNITE;
  if (proche < 6e7) return proche * kmParUnite(b, pois);
  // Un très grand système déborde de l'échelle logarithmique : dedans, l'échelle est exacte ;
  // vu de loin, tout y est à la distance de son étoile
  const chezA = etoileDe(a, pois);
  const chezB = etoileDe(b, pois);
  if (chezA && chezA === chezB) return proche * KM_PAR_UNITE;
  v1.copy(a).setLength(chezA ? chezA.data.lightYears * AL_KM : kmReels(a.length()));
  v2.copy(b).setLength(chezB ? chezB.data.lightYears * AL_KM : kmReels(b.length()));
  return v1.distanceTo(v2);
}

// Un format par précision, gardé : le recréer à chaque image coûte cher
const formats = [0, 1, 2].map((chiffres) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits: chiffres }));
const nombre = (n, chiffres = 0) => formats[chiffres].format(n);

export function formatKm(km) {
  if (km < 1) return `${nombre(km * 1000)} m`;
  if (km < 10) return `${nombre(km, 1)} km`;
  if (km < 1e6) return `${nombre(km < 1000 ? km : Math.round(km / 100) * 100)} km`;
  if (km < 0.1 * UA_KM) return `${nombre(km / 1e6, 1)} ${t("M km", "M km")}`;
  const al = km / AL_KM;
  if (al < 0.1) return `${nombre(km / UA_KM, km < 100 * UA_KM ? 2 : 0)} ${t("UA", "AU")}`;
  const unite = t("AL", "ly");
  if (al < 1e6) return `${nombre(al, al < 100 ? 1 : 0)} ${unite}`;
  if (al < 1e9) return `${nombre(al / 1e6, 1)} ${t("millions d'AL", "million ly")}`;
  return `${nombre(al / 1e9, 1)} ${t("milliards d'AL", "billion ly")}`;
}

export function formatVitesse(kmParSeconde) {
  const c = kmParSeconde / C_KM_S;
  if (kmParSeconde < 1) return `${nombre(kmParSeconde * 1000)} m/s`;
  if (c < 0.1) return `${nombre(kmParSeconde, kmParSeconde < 10 ? 1 : 0)} km/s`;
  if (kmParSeconde > AL_KM / 10) {
    const al = kmParSeconde / AL_KM;
    return `${al >= 1e6 ? `${nombre(al / 1e6, 1)} ${t("M", "M")}` : nombre(al, 1)} ${t("AL/s", "ly/s")}`;
  }
  return `${nombre(c, c < 10 ? 2 : 0)} × c`;
}
