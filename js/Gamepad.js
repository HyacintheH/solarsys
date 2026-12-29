/**
 * Manettes et joysticks. À chaque image, les sticks remplissent ship.axes (de -1 à 1) ;
 * les boutons déclenchent les actions du simulateur.
 */
import { settings } from "./Settings.js";

const DEAD = 0.14; // un stick au repos n'est jamais tout à fait à zéro
const curve = (value = 0) => {
  const size = Math.abs(value);
  return size < DEAD ? 0 : Math.sign(value) * Math.min(1, (size - DEAD) / (1 - DEAD)) ** 1.6;
};
const NEUTRAL = { turn: 0, pitch: 0, lift: 0, throttle: 0, boost: false, brake: false };

export function createGamepad(ship, actions) {
  let index = null;
  let before = [];
  const read = () => {
    let pads = [];
    try { pads = [...(navigator.getGamepads?.() || [])]; } catch { /* accès refusé dans certaines pages intégrées */ }
    return pads[index]?.connected ? pads[index] : null;
  };
  // Avec plusieurs appareils, le dernier dont on presse un bouton prend les commandes
  const choose = () => {
    let pads = [];
    try { pads = [...(navigator.getGamepads?.() || [])]; } catch { return; }
    const pressed = pads.find((p) => p?.connected && p.buttons.some((b) => b.pressed));
    if (pressed && pressed.index !== index) {
      index = pressed.index;
      before = pressed.buttons.map((b) => b.pressed);
    }
  };

  return {
    name: () => read()?.id.replace(/\s*\(.*$/, "") || "",
    update() {
      choose();
      const pad = read();
      if (!pad) {
        Object.assign(ship.axes, NEUTRAL);
        return;
      }
      const value = (i) => pad.buttons[i]?.value || 0;
      const down = (i) => !!pad.buttons[i]?.pressed;
      const pitch = -curve(pad.axes[1]) * (settings.invertY ? -1 : 1);
      if (pad.mapping === "standard") {
        Object.assign(ship.axes, {
          turn: -curve(pad.axes[0]),
          pitch,
          lift: -curve(pad.axes[3]),
          throttle: value(7) - value(6),
          boost: down(5),
          brake: down(4),
        });
        const hit = (i) => down(i) && !before[i];
        if (hit(0)) actions.main();
        if (hit(1)) actions.back();
        if (hit(2)) actions.jump();
        if (hit(3)) actions.view();
        if (hit(9)) actions.pause();
        if (hit(14)) actions.course(-1);
        if (hit(15)) actions.course(1);
      } else {
        // Joystick : seuls le manche et les premiers boutons sont à la même place partout
        Object.assign(ship.axes, {
          turn: -curve(pad.axes[0]), pitch, lift: 0,
          throttle: (down(0) ? 1 : 0) - (down(3) ? 1 : 0), boost: down(1), brake: down(2),
        });
        if (down(0) && !before[0]) actions.launch();
      }
      before = pad.buttons.map((b) => b.pressed);
    },
  };
}
