import { ShipAudio } from "./ShipAudio.js";

export class LaunchAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noMusic = false;
    this.unlocked = false;
    this.launchActive = false;
    this.phase = -1;
    this.onUnlock = null;
    this.nodes = {};
    this.ship = null; // musique et sons de vol
    this._bindUnlock();
  }

  _bindUnlock() {
    const tryUnlock = () => this.unlock();
    ["pointerdown", "keydown", "touchstart"].forEach((evt) => {
      window.addEventListener(evt, tryUnlock, { passive: true });
    });
  }

  _createNoiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buf;
  }

  _buildGraph() {
    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    const noise = ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer();
    noise.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 110;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    noise.connect(rumbleFilter).connect(rumbleGain).connect(master);

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = "bandpass";
    airFilter.frequency.value = 420;
    airFilter.Q.value = 0.7;
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    noise.connect(airFilter).connect(airGain).connect(master);

    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = "bandpass";
    whooshFilter.frequency.value = 600;
    whooshFilter.Q.value = 1.2;
    const whooshGain = ctx.createGain();
    whooshGain.gain.value = 0;
    noise.connect(whooshFilter).connect(whooshGain).connect(master);

    const boomFilter = ctx.createBiquadFilter();
    boomFilter.type = "highpass";
    boomFilter.frequency.value = 300;
    const boomGain = ctx.createGain();
    boomGain.gain.value = 0;
    noise.connect(boomFilter).connect(boomGain).connect(master);

    noise.start();

    const subGain = ctx.createGain();
    subGain.gain.value = 0;
    [38, 57.3].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.value = f;
      osc.connect(subGain);
      osc.start();
    });
    subGain.connect(master);

    const padGain = ctx.createGain();
    padGain.gain.value = 0;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = 620;
    [73.42, 110.0, 174.61, 293.66].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 3 ? "triangle" : "sine";
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 3 ? 0.08 : 0.32 / (i + 1);
      osc.connect(g).connect(padFilter);
      osc.start();
    });
    padFilter.connect(padGain).connect(master);

    this.nodes = {
      rumbleFilter, rumbleGain,
      airFilter, airGain,
      whooshFilter, whooshGain,
      boomGain,
      subGain,
      padGain,
    };
    this.ship = new ShipAudio(ctx, master);
    this.ship.musicOff = this.noMusic;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.ctx = window.boot?.ctx || new Ctx(); // déjà ouvert si l'on a cliqué pendant le chargement
        this._buildGraph();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().then(() => {
          this.unlocked = true;
          this._applyMaster();
          if (this.onUnlock) this.onUnlock();
        }).catch(() => {});
      } else {
        this.unlocked = true;
        this._applyMaster();
        if (this.onUnlock) this.onUnlock();
      }
    } catch (err) {
      console.warn("Audio indisponible:", err);
    }
  }

  _applyMaster() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(
      this.unlocked && !this.muted ? 0.85 : 0,
      now,
      0.12
    );
  }

  setMuted(muted) {
    this.muted = muted;
    if (!muted) this.unlock();
    this._applyMaster();
  }

  setNoMusic(noMusic) {
    this.noMusic = noMusic;
    this.ship?.setMusic(!noMusic);
    if (noMusic) {
      this.stopBells();
      if (this.nodes.padGain) this._set(this.nodes.padGain.gain, 0.0001, 0.2);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return !this.muted;
  }

  /** Volée de cloches synthétisée (aucun fichier audio). */
  playBells(seconds) {
    if (!this.ctx || !this.master) return;
    this.stopBells();
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.5;
    bus.connect(this.master);
    this.bells = bus;
    if (this.noMusic) return; // le bus reste : le meuglement y passe
    const notes = [392, 440, 493.9, 293.7];
    const partials = [[0.5, 0.5, 3.2], [1, 1, 2.2], [1.19, 0.6, 1.6], [1.5, 0.35, 1.2], [2, 0.5, 1], [2.66, 0.2, 0.6]];
    for (let i = 0; i * 0.55 < seconds; i++) {
      const at = ctx.currentTime + 0.1 + i * 0.55 + Math.random() * 0.05;
      partials.forEach(([ratio, level, decay]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = notes[i % notes.length] * ratio;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.11 * level, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        osc.connect(g).connect(bus);
        osc.start(at);
        osc.stop(at + decay + 0.1);
      });
    }
  }

  stopBells() {
    const bus = this.bells;
    if (!bus) return;
    this.bells = null;
    bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    setTimeout(() => bus.disconnect(), 3000);
  }

  /** Un meuglement, `delay` secondes plus tard. */
  moo(delay = 0) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(105, at);
    osc.frequency.linearRampToValueAtTime(150, at + 0.35);
    osc.frequency.linearRampToValueAtTime(92, at + 1.3);
    filter.type = "lowpass";
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(300, at);
    filter.frequency.linearRampToValueAtTime(850, at + 0.4);
    filter.frequency.linearRampToValueAtTime(350, at + 1.3);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.3, at + 0.15);
    g.gain.setValueAtTime(0.3, at + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
    osc.connect(filter).connect(g).connect(this.bells || this.master); // coupé si on passe l'intro
    osc.start(at);
    osc.stop(at + 1.5);
  }

  startLaunch() {
    this.launchActive = true;
    this.phase = -1;
    this.unlock();
  }

  _set(param, value, tau = 0.08) {
    if (!this.ctx || !param) return;
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  _chime(freq = 660, duration = 0.45, level = 0.08) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(level, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  _sonicBoom() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.75);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.35, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.95);

    this.nodes.boomGain.gain.cancelScheduledValues(now);
    this.nodes.boomGain.gain.setValueAtTime(0.0001, now);
    this.nodes.boomGain.gain.linearRampToValueAtTime(0.22, now + 0.06);
    this.nodes.boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
  }

  update(t, speedNorm) {
    if (!this.ctx || !this.unlocked || !this.nodes.rumbleGain) return;
    const n = this.nodes;

    if (this.launchActive) {
      const ignition = Math.min(1, Math.max(0, (t - 0.05) / 0.07));
      const airDensity = 1 - Math.min(1, Math.max(0, (t - 0.2) / 0.55));
      const engine = ignition * (0.35 + speedNorm * 0.65);

      this._set(n.rumbleGain.gain, engine * airDensity * 0.52, 0.1);
      this._set(n.rumbleFilter.frequency, 95 + speedNorm * 220 * airDensity, 0.15);
      this._set(n.subGain.gain, engine * airDensity * 0.19, 0.12);
      this._set(n.airGain.gain, engine * airDensity * 0.26, 0.12);
      this._set(n.airFilter.frequency, 380 + speedNorm * 1350, 0.15);

      const inClouds =
        Math.min(1, Math.max(0, (t - 0.26) / 0.08)) *
        (1 - Math.min(1, Math.max(0, (t - 0.56) / 0.1)));
      this._set(n.whooshGain.gain, inClouds * (0.18 + speedNorm * 0.24), 0.12);
      this._set(n.whooshFilter.frequency, 320 + Math.sin(t * 22) * 180 + speedNorm * 700, 0.08);

      const spacePad = Math.min(1, Math.max(0, (t - 0.62) / 0.3));
      const musicOn = this.ship.musicState === "playing";
      this._set(n.padGain.gain, musicOn || this.noMusic ? 0.0001 : 0.16 * spacePad, musicOn ? 2 : 0.3);
      if (!this.muted) {
        if (t > 0.1) this.ship.loadMusic(); // téléchargée pendant la montée
        if (t > 0.7) this.ship.startMusic();
      }
    } else {
      this._set(n.rumbleGain.gain, 0.0001, 0.4);
      this._set(n.airGain.gain, 0.0001, 0.4);
      this._set(n.whooshGain.gain, 0.0001, 0.3);
      this._set(n.subGain.gain, 0.0001, 0.4);
      this._set(n.padGain.gain, this.noMusic ? 0.0001 : 0.11, 0.6);
    }

    const phase = t < 0.11 ? 0 : t < 0.34 ? 1 : t < 0.56 ? 2 : t < 0.8 ? 3 : 4;
    if (this.launchActive && phase !== this.phase) {
      this.phase = phase;
      if (phase === 0) this._chime(523.25, 0.5, 0.07);
      else if (phase === 2) this._chime(659.25, 0.4, 0.06);
      else if (phase === 3) {
        this._sonicBoom();
        this._chime(783.99, 0.6, 0.07);
      } else if (phase === 4) this._chime(987.77, 0.8, 0.07);
    }
  }

  /** En vol : musique et sons du vaisseau. Sans le son, rien n'est téléchargé. */
  updateFlight(state) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    this.ship.update(state);
    // La nappe de synthèse ne sert que si la musique manque
    this._set(this.nodes.padGain.gain, this.ship.musicState === "failed" ? 0.11 : 0.0001, 2);
  }

  endLaunch() {
    this.launchActive = false;
    if (this.ctx && this.nodes.whooshGain) {
      this.update(1, 0);
      this._chime(1174.66, 0.9, 0.06);
    }
  }
}
