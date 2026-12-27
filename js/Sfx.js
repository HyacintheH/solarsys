/** Petits sons de synthèse des jeux ; muets tant que le son n'est pas activé. */
export function sfx(audio) {
  const ready = () => audio?.ctx && audio.master && audio.unlocked && !audio.muted;
  const envelope = (node, at, duration, level) => {
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + Math.min(0.05, duration / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    node.connect(g).connect(audio.master);
  };
  return {
    tone(from, to, duration, level = 0.2, type = "sine", delay = 0) {
      if (!ready()) return;
      const at = audio.ctx.currentTime + delay;
      const osc = audio.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + duration);
      envelope(osc, at, duration, level);
      osc.start(at);
      osc.stop(at + duration + 0.05);
    },
    noise(from, to, duration, level = 0.3, delay = 0) {
      if (!ready()) return;
      const at = audio.ctx.currentTime + delay;
      const buffer = audio.ctx.createBuffer(1, Math.ceil(audio.ctx.sampleRate * duration), audio.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = audio.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, at + duration);
      src.connect(filter);
      envelope(filter, at, duration, level);
      src.start(at);
    },
  };
}
