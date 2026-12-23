/** Sound for /bottle/, made on the fly: surf, a cork, a splash, and the tune of each message. */
const SCALE = [0, 2, 4, 7, 9]; // pentatonic, so no message sounds wrong

export class BottleSound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private room!: ConvolverNode;
  private hiss!: AudioBuffer;
  on = false;

  /** Only ever called from a click. */
  set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (on) void this.ctx!.resume();
    else void this.ctx?.suspend();
  }

  /** Silence while the page is off screen, without forgetting the visitor's choice. */
  pause(paused: boolean) {
    if (!this.ctx || !this.on) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private build() {
    const ctx = (this.ctx = new AudioContext());
    const limiter = ctx.createDynamicsCompressor();
    limiter.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = 1.3;
    this.out.connect(limiter);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const h = this.hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    const tail = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    this.room.connect(wet).connect(this.out);

    // surf: two bands of noise that swell at different speeds, so it never quite repeats
    for (const [freq, level, rate, side] of [[420, 0.075, 0.11, -0.3], [1500, 0.022, 0.083, 0.35]]) {
      const src = ctx.createBufferSource();
      src.buffer = this.hiss;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = level;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = level * 0.8;
      lfo.connect(depth).connect(g.gain);
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      src.connect(f).connect(g).connect(pan).connect(this.out);
      src.start();
      lfo.start();
    }
  }

  private voice(source: AudioScheduledSourceNode, chain: AudioNode[], t: number, attack: number, length: number, level: number, pan = 0) {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + length);
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    [source, ...chain, gain, side].reduce((a, b) => (a.connect(b), b));
    side.connect(this.out);
    side.connect(this.room);
    source.start(t);
    source.stop(t + length + 0.05);
  }

  /** A struck bottle: a pure tone with one glassy overtone. */
  private glass(step: number, t: number, level: number, pan = 0) {
    const f = 392 * 2 ** ((12 * Math.floor(step / 5) + SCALE[step % 5]) / 12);
    [[1, 1, 1.5], [2.76, 0.22, 0.45]].forEach(([times, part, length]) => {
      const osc = this.ctx!.createOscillator();
      osc.frequency.value = f * times;
      this.voice(osc, [], t, 0.005, length, level * part, pan);
    });
  }

  private noise(freq: number, t: number, length: number, level: number) {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.hiss;
    src.loop = true;
    const f = this.ctx!.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + length);
    this.voice(src, [f], t, 0.01, length, level);
  }

  cork() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(820, t + 0.07);
    this.voice(osc, [], t, 0.004, 0.14, 0.4);
    this.glass(4, t + 0.12, 0.08);
  }

  splash() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    this.noise(1400, t, 0.7, 0.5);
    this.noise(500, t + 0.08, 0.9, 0.35);
  }

  mark(pan = 0) {
    if (this.on && this.ctx) this.glass(7, this.ctx.currentTime + 0.01, 0.1, pan);
  }

  ashore() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.05;
    this.noise(700, t, 1.2, 0.25);
    [0, 2, 4, 5].forEach((s, i) => this.glass(s, t + 0.15 + i * 0.13, 0.13));
  }

  /** Plays the notes of a message and returns how long that takes, in seconds. */
  play(notes: number[]) {
    if (!this.on || !this.ctx) return 0;
    const t = this.ctx.currentTime + 0.05;
    notes.forEach((n, i) => n >= 0 && this.glass(n, t + i * 0.24, 0.15, Math.sin(i * 0.7) * 0.4));
    return notes.length * 0.24 + 1.5;
  }
}
