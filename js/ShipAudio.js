// Ambiance en vol : musique en boucle + sons du vaisseau, générés en direct.
// Le morceau est en mi mineur : les bips piochent dans les mêmes notes (pentatonique de mi).
const MUSIC_SRC = "audio/space-ambient.mp3";
const LOOP_START = 0.2; // le fichier déborde de 0,4 s de chaque côté : boucle sans clic
const LOOP_LENGTH = 155;

const VOLUME = { music: 0.75, ship: 0.75, beeps: 1.7 };
const NOTES = { E5: 659.25, G5: 783.99, A5: 880, B5: 987.77, D6: 1174.66, E6: 1318.51, G6: 1567.98, B6: 1975.53 };

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max) => min + Math.random() * (max - min);

export class ShipAudio {
  constructor(ctx, output) {
    this.ctx = ctx;
    this.musicState = "idle"; // idle | loading | ready | playing | failed
    this.wantsMusic = false;
    this.musicOff = false; // « sans musique » : les sons du vaisseau restent
    this.prev = { warp: null, boosting: false, braking: false, throttle: 0, near: null };
    this.rpm = 0; // régime du moteur : 0 au repos, 1 en croisière, 1,7 au turbo
    this.next = {};
    this._build(output);
  }

  _gain(value, target) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    g.connect(target);
    return g;
  }

  _filter(type, frequency, Q, target) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    f.connect(target);
    return f;
  }

  _build(output) {
    const ctx = this.ctx;
    this.musicGain = this._gain(0, output);
    // Limiteur : le turbo et le saut restent puissants sans saturer
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    limiter.connect(this._gain(0.55, output));
    this.shipGain = this._gain(0, limiter);

    // Bips : son direct + écho de cabine
    this.beepBus = this._gain(VOLUME.beeps, this.shipGain);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const damp = this._filter("lowpass", 2400, 0.5, delay);
    const feedback = this._gain(0.38, damp);
    const wet = this._gain(0.3, this.shipGain);
    delay.connect(feedback);
    delay.connect(wet);
    this.beepBus.connect(damp);

    // Souffle continu (bruit blanc) partagé par la ventilation, le réacteur et les jets
    const len = ctx.sampleRate * 4;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.start();

    // Turbulences : grondement sourd de la coque
    this.rumbleGain = this._gain(0, this.shipGain);
    source.connect(this._filter("lowpass", 110, 1.4, this.rumbleGain));

    // Ventilation de la cabine
    source.connect(this._filter("bandpass", 520, 0.6, this._gain(0.016, this.shipGain)));

    // Réacteur : souffle + bourdon grave + sifflement de turbine, tous pilotés par le régime
    this.thrustGain = this._gain(0, this.shipGain);
    this.thrustFilter = this._filter("lowpass", 160, 0.9, this.thrustGain);
    source.connect(this.thrustFilter);

    const voice = (type, freqs, output) => freqs.map((freq) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.connect(output);
      osc.start();
      return { osc, freq };
    });
    this.engineGain = this._gain(0, this.shipGain);
    this.engineFilter = this._filter("lowpass", 200, 2.5, this.engineGain);
    this.engine = voice("sawtooth", [41.2, 41.7, 82.41], this.engineFilter);
    this.turbineGain = this._gain(0, this.shipGain);
    this.turbine = voice("triangle", [329.63, 331.9], this.turbineGain);

    // Hyperespace : grondement du tunnel et battement grave
    this.tunnelGain = this._gain(0, this.shipGain);
    this.tunnelFilter = this._filter("bandpass", 420, 0.6, this.tunnelGain);
    source.connect(this.tunnelFilter);
    voice("sawtooth", [55, 55.6, 82.41], this._filter("lowpass", 240, 1, this.tunnelGain));
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    lfo.connect(this._gain(170, this.tunnelFilter.frequency));
    lfo.start();
  }

  // --- MUSIQUE ---
  async loadMusic() {
    if (this.musicState !== "idle" || this.musicOff) return; // rien à télécharger
    this.musicState = "loading";
    try {
      const res = await fetch(MUSIC_SRC);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.musicBuffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
      this.musicState = "ready";
      if (this.wantsMusic) this.startMusic();
    } catch (err) {
      this.musicState = "failed"; // la nappe de synthèse de LaunchAudio reste en place
      console.warn("Musique indisponible:", err);
    }
  }

  setMusic(on) {
    this.musicOff = !on;
    if (on && this.wantsMusic && this.musicState !== "playing") this.startMusic();
    if (this.musicState === "playing") this.musicGain.gain.setTargetAtTime(on ? VOLUME.music : 0, this.ctx.currentTime, 0.2);
  }

  /** La musique s'efface derrière la voix d'un voyage commenté. */
  duck(on) {
    this.ducked = on;
    if (this.musicState === "playing" && !this.musicOff) this.musicGain.gain.setTargetAtTime(VOLUME.music * (on ? 0.25 : 1), this.ctx.currentTime, 0.6);
  }

  startMusic() {
    this.wantsMusic = true;
    if (this.musicOff) return;
    if (this.musicState === "idle") this.loadMusic();
    if (this.musicState !== "ready") return;
    this.musicState = "playing";
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    src.loopStart = LOOP_START;
    src.loopEnd = LOOP_START + LOOP_LENGTH;
    src.connect(this.musicGain);
    src.start(0, LOOP_START);
    this.musicGain.gain.setTargetAtTime(VOLUME.music * (this.ducked ? 0.25 : 1), this.ctx.currentTime, 2);
  }

  // --- BRIQUES SONORES ---
  _beep(when, freq, duration, level, { type = "sine", pan = 0, to = freq } = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, when + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(level, when + 0.006);
    g.gain.setValueAtTime(level, when + duration * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(this.beepBus);
    } else g.connect(this.beepBus);
    osc.start(when);
    osc.stop(when + duration + 0.02);
  }

  _hiss(when, duration, level, from, to, Q = 0.8) {
    const g = this._gain(0, this.shipGain);
    const f = this._filter("bandpass", from, Q, g);
    f.frequency.setValueAtTime(from, when);
    f.frequency.exponentialRampToValueAtTime(to, when + duration);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(level, when + duration * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.connect(f);
    src.start(when, Math.random() * 3);
    src.stop(when + duration + 0.05);
  }

  // --- VIE DE BORD (au hasard, jamais au même rythme) ---
  _telemetry(now) {
    const pan = between(-0.6, 0.6);
    const count = pick([2, 2, 3, 4]);
    const base = pick([NOTES.E6, NOTES.B5, NOTES.D6]);
    for (let i = 0; i < count; i++) {
      const last = i === count - 1;
      this._beep(now + i * 0.14, last ? pick([NOTES.G6, NOTES.B6, NOTES.E6]) : base, last ? 0.12 : 0.07, 0.05, { pan });
    }
  }

  _sonar(now) {
    this._beep(now, NOTES.E5, 1.1, 0.075, { pan: between(-0.3, 0.3), to: NOTES.E5 * 0.985 });
    this._beep(now, NOTES.E6, 0.5, 0.02);
  }

  _computer(now) {
    const pan = pick([-0.7, 0.7]);
    let at = now;
    for (let i = 0; i < 12; i++) {
      this._beep(at, pick(Object.values(NOTES)) * 2, 0.028, 0.02, { type: "square", pan });
      at += pick([0.045, 0.045, 0.09]);
    }
  }

  _valve(now) {
    this._hiss(now, between(0.5, 0.9), 0.05, 3200, 1400);
    this._beep(now, 95, 0.09, 0.12, { type: "triangle", to: 60 });
  }

  // --- ÉVÉNEMENTS DE VOL ---
  _ignition(now) {
    this._beep(now, 130, 0.3, 0.2, { to: 48 });
    this._hiss(now, 0.7, 0.28, 250, 1300);
  }

  _afterburner(now) {
    this._beep(now, 150, 0.55, 0.38, { to: 34 });
    this._hiss(now, 1.3, 0.5, 300, 3200, 0.6);
  }

  _brake(now) {
    this._hiss(now, 0.8, 0.3, 2600, 500, 0.9);
  }

  /** Charge des bobines : tout grimpe vers l'aigu jusqu'au saut. */
  _warpCharge(now) {
    this._beep(now, NOTES.B5, 0.08, 0.06);
    this._beep(now + 0.1, NOTES.E6, 0.12, 0.06);
    [[55, 440], [82.41, 659], [110.6, 890]].forEach(([from, to], i) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + 1.15);
      const g = this._gain(0, this.shipGain);
      const f = this._filter("lowpass", 300, 3, g);
      f.frequency.exponentialRampToValueAtTime(4200, now + 1.15);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.1 - i * 0.02, now + 1.1);
      g.gain.linearRampToValueAtTime(0, now + 1.2);
      osc.connect(f);
      osc.start(now);
      osc.stop(now + 1.25);
    });
  }

  _warpJump(now) {
    this._beep(now, 170, 1.5, 0.5, { to: 26 });
    this._beep(now, 1800, 0.5, 0.05, { type: "sawtooth", to: 60 });
    this._hiss(now, 0.35, 0.9, 2800, 900, 0.4);
    this._hiss(now + 0.05, 1.8, 0.6, 1600, 160, 0.6);
  }

  _warpExit(now) {
    this._hiss(now, 1.1, 0.7, 2400, 90, 0.6);
    this._beep(now, 120, 0.9, 0.5, { to: 30 });
    this._beep(now, 700, 0.55, 0.05, { type: "sawtooth", to: 50 });
    [NOTES.E5, NOTES.B5, NOTES.E6].forEach((f, i) => this._beep(now + 0.95 + i * 0.16, f, 0.3, 0.05));
  }

  _proximity(now) {
    [0, 0.2].forEach((d) => {
      this._beep(now + d, NOTES.A5, 0.07, 0.06);
      this._beep(now + d + 0.08, NOTES.D6, 0.09, 0.06);
    });
  }

  _every(name, now, min, max, play) {
    if (this.next[name] === undefined) this.next[name] = now + between(min * 0.2, max * 0.6);
    if (now < this.next[name]) return;
    this.next[name] = now + between(min, max);
    play.call(this, now + 0.02);
  }

  /**
   * Appelé à chaque image du vol. speed : 1 = pleine vitesse de croisière ; throttle : -1 à 1 ;
   * warp : null | charge | tunnel | exit ; warpT : avancement de la phase ; near : lieu à portée.
   */
  update({ speed = 0, throttle = 0, braking = false, boosting = false, warp = null, warpT = 0, near = null, presence = 1, turbulence = 0, alarm = false }) {
    const now = this.ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, now - (this.lastUpdate ?? now)));
    this.lastUpdate = now;
    const smooth = (param, value, tau) => param.setTargetAtTime(value, now, tau);
    this.startMusic();

    // Le régime suit les gaz avec de l'inertie : il monte vite, redescend lentement
    const s = Math.min(1, speed);
    const over = Math.min(1, Math.max(0, (speed - 1) / 4.5));
    let target = s * 0.55 + (throttle ? 0.45 : 0);
    if (boosting) target = 1.2 + over * 0.5;
    if (braking) target = 0.1;
    if (warp === "charge") target = warpT * 1.2;
    else if (warp) target = warp === "exit" ? 0.2 : 0.5;
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / (target > this.rpm ? 0.55 : 0.8)));
    const rpm = this.rpm;
    const load = throttle || boosting ? 1 : 0.55; // sous charge, le moteur gronde davantage

    smooth(this.shipGain.gain, VOLUME.ship * presence, 0.3);
    smooth(this.rumbleGain.gain, turbulence * (0.7 + 0.5 * Math.random()), 0.05);
    smooth(this.thrustGain.gain, 0.02 + rpm * rpm * 0.3 * load, 0.08);
    smooth(this.thrustFilter.frequency, 120 + rpm * rpm * 1100, 0.08);
    smooth(this.engineGain.gain, 0.025 + rpm * 0.12 * load, 0.08);
    smooth(this.engineFilter.frequency, 140 + rpm * 900, 0.08);
    this.engine.forEach(({ osc, freq }) => smooth(osc.frequency, freq * (1 + rpm * 1.9), 0.06));
    smooth(this.turbineGain.gain, Math.min(0.03, rpm * rpm * 0.018), 0.08);
    this.turbine.forEach(({ osc, freq }) => smooth(osc.frequency, freq * (0.6 + rpm * 1.9), 0.06));
    smooth(this.tunnelGain.gain, warp === "tunnel" ? 0.3 : 0, warp === "tunnel" ? 0.12 : 0.2);
    // La musique s'efface pendant le saut
    if (this.musicState === "playing" && !this.musicOff && !!warp !== !!this.prev.warp) {
      smooth(this.musicGain.gain, (warp ? 0.35 : this.ducked ? 0.25 : 1) * VOLUME.music, warp ? 0.3 : 1.2);
    }

    const { prev } = this;
    if (warp !== prev.warp) {
      if (warp === "charge") this._warpCharge(now);
      else if (warp === "tunnel") this._warpJump(now);
      else if (warp === "exit") this._warpExit(now);
    }
    if (!warp) {
      if (boosting && !prev.boosting) this._afterburner(now);
      else if (throttle && !prev.throttle && s < 0.5) this._ignition(now);
      if (braking && !prev.braking) this._brake(now);
      if (near && near !== prev.near) this._proximity(now + 1.6);
    }
    this.prev = { warp, boosting: boosting && !warp, braking, throttle, near: warp ? prev.near : near };

    // Klaxon du cockpit : deux tons, tant que l'alarme est allumée
    if (alarm && now >= (this.nextAlarm ?? 0)) {
      this.nextAlarm = now + 1.1;
      this._beep(now, NOTES.A5, 0.28, 0.09, { type: "square" });
      this._beep(now + 0.34, NOTES.E5, 0.28, 0.09, { type: "square" });
    }

    if (warp) return;
    this._every("telemetry", now, 5, 11, this._telemetry);
    this._every("sonar", now, 13, 22, this._sonar);
    this._every("computer", now, 18, 34, this._computer);
    this._every("valve", now, 24, 45, this._valve);
  }
}
