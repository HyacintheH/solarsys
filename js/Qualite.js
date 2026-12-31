/**
 * Finesse de l'image selon l'appareil. En automatique, on part de la meilleure et on ne baisse
 * que si l'affichage saccade ET que baisser le rend vraiment plus fluide ; sinon on remonte.
 */
import { settings, save } from "./Settings.js";

const SLOW = 40; // images par seconde en dessous desquelles on allège
const FAST = 55; // au-dessus, on retente un cran plus fin
const WINDOW = 2; // secondes par mesure
const GAIN = 1.08; // fluidité à gagner pour garder un cran plus bas

export function createQuality(apply) {
  const steps = () => {
    const best = Math.min(window.devicePixelRatio || 1, 2);
    // Jamais moins d'un point par pixel de mise en page : l'image reste nette
    const least = Math.min(best, Math.max(1, best * 0.6));
    return best - least < 0.05 ? [best] : [best, (best + least) / 2, least];
  };
  let ladder = steps();
  let step = 0;
  let time = 0;
  let frames = 0;
  let calm = 0;
  let trial = null; // fluidité avant d'avoir baissé d'un cran
  let ceiling = 0; // cran le plus fin que l'appareil tient
  let locked = false; // baisser ne sert à rien : le frein est ailleurs

  const set = (next) => {
    step = Math.max(0, Math.min(ladder.length - 1, next));
    apply(ladder[step]);
  };
  const restart = () => { time = frames = calm = 0; trial = null; };
  const mode = () => settings.quality || "auto";

  function start() {
    ladder = steps();
    ceiling = 0;
    locked = false;
    restart();
    set(mode() === "light" ? ladder.length - 1 : 0);
  }

  // L'onglet revient au premier plan : le temps passé ailleurs ne compte pas
  document.addEventListener("visibilitychange", restart);

  return {
    start,
    get ratio() { return ladder[step]; },
    choose(value) {
      settings.quality = value;
      save();
      start();
    },
    /** `dt` : durée réelle de l'image ; `busy` : chargement ou saut, la mesure ne vaudrait rien. */
    update(dt, busy) {
      if (mode() !== "auto" || ladder.length < 2) return;
      if (busy || dt > 0.5) return restart();
      time += dt;
      frames += 1;
      if (time < WINDOW) return;
      const fps = frames / time;
      time = frames = 0;
      if (trial) {
        const helped = fps > trial * GAIN;
        trial = null;
        if (!helped) {
          locked = true;
          return set(step - 1);
        }
      }
      if (fps < SLOW && step < ladder.length - 1 && !locked) {
        trial = fps;
        calm = 0;
        ceiling = step + 1;
        return set(step + 1);
      }
      calm = fps > FAST ? calm + 1 : 0;
      if (calm >= 5 && step > ceiling) set(step - 1);
      // Un cran perdu dans un passage chargé se regagne au bout d'une minute fluide
      if (calm >= 30 && ceiling > 0) { ceiling -= 1; calm = 0; set(step - 1); }
    },
  };
}
