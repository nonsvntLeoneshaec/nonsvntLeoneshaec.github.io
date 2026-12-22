/** Sound for the 3D game, synthesised on the fly: wind, steps, meows with a direction, chimes, a dawn chord. */
export class NightSound {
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

  /** Silence while the game is off screen, without forgetting the visitor's choice. */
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
    this.out.gain.value = 1.6;
    this.out.connect(limiter);

    this.hiss = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const h = this.hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;

    const tail = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.room.connect(wet).connect(this.out);

    // wind: filtered noise that slowly swells
    const wind = ctx.createBufferSource();
    wind.buffer = this.hiss;
    wind.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 360;
    const level = ctx.createGain();
    level.gain.value = 0.07;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 0.035;
    swell.connect(depth).connect(level.gain);
    wind.connect(low).connect(level).connect(this.out);
    wind.start();
    swell.start();
  }

  private voice(source: AudioScheduledSourceNode, chain: AudioNode[], t: number, attack: number, length: number, level: number, pan = 0, echo = 0.5) {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + length);
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    [source, ...chain, gain, side].reduce((a, b) => (a.connect(b), b));
    side.connect(this.out);
    const send = ctx.createGain();
    send.gain.value = echo;
    side.connect(send).connect(this.room);
    source.start(t);
    source.stop(t + length + 0.05);
  }

  /** `dist` is what the player should hear, so the ear and the wave of light tell the same story. */
  meow(pan: number, dist: number, delay = 0) {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.03 + delay;
    const pitch = 0.92 + Math.random() * 0.2;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(430 * pitch, t);
    osc.frequency.linearRampToValueAtTime(720 * pitch, t + 0.2);
    osc.frequency.linearRampToValueAtTime(600 * pitch, t + 0.45);
    osc.frequency.linearRampToValueAtTime(390 * pitch, t + 0.8);
    const mouth = ctx.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.Q.value = 2.2;
    mouth.frequency.setValueAtTime(550, t);
    mouth.frequency.linearRampToValueAtTime(1900, t + 0.24);
    mouth.frequency.linearRampToValueAtTime(650, t + 0.8);
    const air = ctx.createBiquadFilter(); // distance dulls the sound
    air.type = 'lowpass';
    air.frequency.value = 600 + 5200 * Math.exp(-dist / 22);
    this.voice(osc, [mouth, air], t, 0.07, 0.9, 0.12 + 0.5 * Math.exp(-dist / 20), pan, 0.3 + Math.min(0.9, dist / 45));
  }

  call() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    [784, 1047].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      this.voice(osc, [], t + i * 0.13, 0.02, 0.28, 0.1, 0, 0.7);
    });
  }

  step() {
    if (!this.on || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.hiss;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 700 + Math.random() * 500;
    this.voice(src, [f], this.ctx.currentTime + 0.01, 0.01, 0.1, 0.055, 0, 0.05);
  }

  /** One stop of the firefly's flight. Brighter spots sound higher. */
  stop(level: number, pan: number, loud = 1) {
    if (!this.on || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const i = Math.max(0, Math.round(12 + Math.log2(Math.max(level, 0.0005)) * 1.6));
    osc.frequency.value = 220 * 2 ** ((12 * Math.floor(i / 5) + [0, 2, 4, 7, 9][i % 5]) / 12);
    this.voice(osc, [], this.ctx.currentTime + 0.01, 0.008, 0.6, 0.12 * loud, pan, 0.6);
  }

  /** The swarm moving: a loose handful of high notes. */
  shimmer(pan: number) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.5;
    for (let i = 0; i < 7; i++) {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = 880 * 2 ** ([0, 2, 4, 7, 9, 12, 14][Math.floor(Math.random() * 7)] / 12);
      this.voice(osc, [], t + i * 0.09 + Math.random() * 0.05, 0.01, 0.9, 0.022, pan + Math.random() * 0.4 - 0.2, 0.9);
    }
  }

  found(n: number) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.05;
    [0, 4, 7, 12].forEach((s, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 330 * 2 ** ((s + [0, 2, 4, 5, 7][n % 5]) / 12);
      this.voice(osc, [], t + i * 0.1, 0.01, 1.3, 0.13, 0, 0.6);
    });
    this.meow(0, 3, 0.35);
  }

  dawn() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.1;
    [130.8, 196, 246.9, 329.6, 392, 587.3].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      this.voice(osc, [], t + i * 0.55, 1.6, 9, 0.09, (i % 3) * 0.4 - 0.4, 0.8);
    });
  }
}
