/** Sound for /marbles/, made on the fly: four instruments, a slow chord underneath, one room around them. */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Partials: ratio, level, seconds until it has died away. */
const VOICES: { parts: [number, number, number][]; level: number }[] = [
  { level: 0.3, parts: [[1, 1, 1.5], [2.01, 0.22, 0.7], [4.1, 0.14, 0.22], [6.8, 0.05, 0.1]] }, // glass
  { level: 0.42, parts: [[1, 1, 0.55], [3.98, 0.28, 0.12], [9.3, 0.1, 0.05]] }, // wood
  { level: 0.5, parts: [] }, // string: see pluck()
  { level: 0.2, parts: [[1, 1, 2.6], [2, 0.42, 1.7], [3, 0.2, 1], [4.24, 0.22, 0.55], [8.4, 0.08, 0.16]] }, // bell
];

export class MarbleSound {
  private ctx: BaseAudioContext | null = null;
  private live: AudioContext | null = null;
  private out!: GainNode;
  private room!: ConvolverNode;
  private pad!: BiquadFilterNode;
  private strings = new Map<number, AudioBuffer>();
  private held: GainNode[] = [];
  on = false;

  /** Only ever called from a click. */
  set(on: boolean) {
    this.on = on;
    if (on && !this.live) {
      this.live = new AudioContext();
      this.build(this.live);
    }
    if (on) void this.live!.resume();
    else void this.live?.suspend();
  }

  /** Silence while the page is off screen, without forgetting the visitor's choice. */
  pause(paused: boolean) {
    if (!this.live || !this.on) return;
    if (paused) void this.live.suspend();
    else void this.live.resume();
  }

  get time() {
    return this.ctx?.currentTime ?? 0;
  }
  get ready() {
    return this.on && this.live?.state === 'running';
  }

  build(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 10;
    // a soft ceiling: quiet sound passes untouched, a pile-up of marbles rounds off below full level
    const trim = ctx.createGain();
    trim.gain.value = 0.4;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 2.5;
      const a = Math.abs(x);
      return Math.sign(x) * (a < 0.55 ? a : 0.55 + 0.35 * Math.tanh((a - 0.55) / 0.35));
    });
    limiter.connect(trim).connect(ceiling).connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = 1.5;
    this.out.connect(limiter);
    const tail = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < d.length; i++) {
        soft += ((Math.random() * 2 - 1) * (1 - i / d.length) ** 3 - soft) * 0.45; // a room with curtains
        d[i] = soft;
      }
    }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.room.connect(wet).connect(this.out);
    this.pad = ctx.createBiquadFilter();
    this.pad.type = 'lowpass';
    this.pad.frequency.value = 700;
    this.pad.connect(this.out);
    this.pad.connect(this.room);
  }

  /** A plucked string: a burst of noise going round a loop that dulls it a little each time. */
  private pluck(midi: number) {
    let buffer = this.strings.get(midi);
    if (buffer) return buffer;
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const period = rate / hz(midi) - 0.5;
    const whole = Math.floor(period);
    const part = period - whole;
    buffer = ctx.createBuffer(1, Math.floor(rate * 2.4), rate);
    const d = buffer.getChannelData(0);
    const loop = new Float32Array(whole + 2);
    let soft = 0;
    for (let i = 0; i < loop.length; i++) loop[i] = soft += (Math.random() * 2 - 1 - soft) * 0.5;
    const n = loop.length;
    const keep = 0.997 - 0.0000022 * hz(midi);
    const back = (i: number, k: number) => loop[(i - k + n * 4) % n];
    let before = 0;
    for (let i = 0; i < d.length; i++) {
      const now = back(i, whole) * (1 - part) + back(i, whole + 1) * part;
      const v = ((now + before) / 2) * keep;
      before = now;
      loop[i % n] = v;
      d[i] = v * Math.min(1, i / 40) * Math.min(1, (d.length - i) / 2000);
    }
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < d.length; i++) d[i] /= peak;
    this.strings.set(midi, buffer);
    return buffer;
  }

  /** One landing. `when` is in the time of the audio clock. */
  note(midi: number, when: number, level: number, side: number, voice: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = Math.max(when, ctx.currentTime);
    const { parts, level: own } = VOICES[voice];
    const top = own * level * (midi > 76 ? 0.75 : 1);
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.7, Math.min(0.7, side));
    gain.connect(pan);
    pan.connect(this.out);
    pan.connect(this.room);
    if (!parts.length) {
      const source = ctx.createBufferSource();
      source.buffer = this.pluck(midi);
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1200 + 5200 * level;
      gain.gain.value = top;
      source.connect(dull).connect(gain);
      source.start(t);
      return;
    }
    for (const [ratio, share, seconds] of parts) {
      const f = hz(midi) * ratio;
      if (f > 14000) continue;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const fade = seconds * (midi < 60 ? 1.3 : 1);
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(top * share * (ratio > 1.5 ? level : 1), t + 0.004); // soft landings sound rounder
      g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      o.connect(g).connect(gain);
      o.start(t);
      o.stop(t + fade + 0.02);
    }
  }

  /** The chord underneath. It swells in while the one before fades. */
  chord(notes: number[], when: number, seconds: number, level = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = Math.max(when, ctx.currentTime);
    const rise = Math.min(1.2, seconds * 0.45);
    for (const m of notes) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.026 * level, t + rise);
      g.gain.setValueAtTime(0.026 * level, t + seconds);
      g.gain.linearRampToValueAtTime(0, t + seconds + rise * 1.4);
      g.connect(this.pad);
      [['triangle', -5], ['sawtooth', 6]].forEach(([type, cents], i) => {
        const o = ctx.createOscillator();
        o.type = type as OscillatorType;
        o.frequency.value = hz(m);
        o.detune.value = Number(cents);
        const share = ctx.createGain();
        share.gain.value = i ? 0.3 : 1;
        o.connect(share).connect(g);
        o.start(t);
        o.stop(t + seconds + rise * 1.4 + 0.05);
      });
      this.held.push(g);
    }
    this.held = this.held.slice(-16);
  }

  /** Let the chord go, when the music changes under it. */
  hush() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const g of this.held) {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    }
    this.held = [];
  }
}

/** Five notes per mood, so any two bars get along. Chords are counted in semitones from the root. */
export const MOODS = [
  { name: 'Morning', root: 50, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [-3, 4, 12], [-7, 0, 9], [-5, 2, 11]] },
  { name: 'Dusk', root: 50, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 15], [-4, 3, 12], [-9, 3, 7], [-2, 5, 14]] },
  { name: 'Lantern', root: 50, scale: [0, 2, 3, 7, 8], chords: [[0, 7, 12], [0, 3, 8], [-5, 2, 7], [0, 7, 14]] },
  { name: 'Island', root: 50, scale: [0, 4, 5, 7, 11], chords: [[0, 7, 16], [-7, 5, 12], [0, 4, 11], [-5, 7, 11]] },
] as const;

export const midiOf = (note: number, mood: number) => MOODS[mood].root + 12 * Math.floor(note / 5) + MOODS[mood].scale[note % 5];
