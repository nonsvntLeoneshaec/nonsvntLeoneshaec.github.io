/**
 * Live score for /predict/. A soft chord sits underneath; the visitor's movement plays the melody
 * (height = pitch, left–right = stereo). While the page guesses right everything stays in tune. As its
 * surprise grows, the chord drifts apart, a sour note creeps in and the melody slips off the scale.
 * Only ever started by a button press.
 */
const ROOT = 174.61; // F3
const SCALE = [0, 2, 4, 7, 9];
const CHORDS = [
  [-12, 0, 7, 16],
  [-15, 0, 4, 9],
  [-7, 0, 5, 9],
  [-10, 2, 5, 12],
];
const LEVEL = 0.5;
const STEP = 0.24;
const hz = (semitones: number) => ROOT * 2 ** (semitones / 12);

export class PredictSound {
  on = false;
  private ac: AudioContext | null = null;
  private master!: GainNode;
  private out!: GainNode;
  private filter!: BiquadFilterNode;
  private sour!: GainNode;
  private voices: { osc: OscillatorNode; index: number; side: number }[] = [];
  private chord = 0;
  private chordAt = 0;
  private noteAt = 0;
  private lastStep = -1;

  private build() {
    const ac = new AudioContext();
    this.ac = ac;
    this.master = ac.createGain();
    this.master.gain.value = 0;
    this.master.connect(ac.createDynamicsCompressor()).connect(ac.destination);

    const reverb = ac.createConvolver();
    const length = Math.floor(ac.sampleRate * 3);
    const impulse = ac.createBuffer(2, length, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6;
    }
    reverb.buffer = impulse;
    const wet = ac.createGain();
    wet.gain.value = 0.45;
    this.out = ac.createGain();
    this.out.connect(this.master);
    this.out.connect(reverb).connect(wet).connect(this.master);

    this.filter = ac.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 700;
    this.filter.connect(this.out);

    CHORDS[0].forEach((semi, index) => {
      for (const side of [-1, 1]) {
        const osc = ac.createOscillator();
        osc.type = side < 0 ? 'triangle' : 'sine';
        osc.frequency.value = hz(semi);
        const gain = ac.createGain();
        gain.gain.value = 0.05;
        osc.connect(gain).connect(this.filter);
        osc.start();
        this.voices.push({ osc, index, side });
      }
    });

    this.sour = ac.createGain();
    this.sour.gain.value = 0;
    this.sour.connect(this.filter);
    for (const semi of [1, 6, 13]) {
      const osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz(semi);
      osc.connect(this.sour);
      osc.start();
    }
  }

  async start() {
    if (!this.ac) this.build();
    this.on = true;
    await this.ac!.resume();
    if (!this.on) return;
    this.master.gain.cancelScheduledValues(this.ac!.currentTime);
    this.master.gain.setTargetAtTime(LEVEL, this.ac!.currentTime, 0.4);
  }

  stop() {
    this.on = false;
    const ac = this.ac;
    if (!ac) return;
    this.master.gain.cancelScheduledValues(ac.currentTime);
    this.master.gain.setTargetAtTime(0, ac.currentTime, 0.2);
    window.setTimeout(() => {
      if (!this.on) void ac.suspend();
    }, 1200);
  }

  /** Call every tick. x, y: 0–1 on the stage. surprise: smoothed, 0–1. */
  update(x: number, y: number, surprise: number, moving: boolean) {
    const ac = this.ac;
    if (!this.on || !ac) return;
    const now = ac.currentTime;
    if (now - this.chordAt > 7) {
      this.chordAt = now;
      this.chord = (this.chord + 1) % CHORDS.length;
    }
    for (const v of this.voices) {
      v.osc.frequency.setTargetAtTime(hz(CHORDS[this.chord][v.index]), now, 0.5);
      v.osc.detune.setTargetAtTime(v.side * (4 + 38 * surprise * surprise), now, 0.25);
    }
    this.sour.gain.setTargetAtTime(0.035 * surprise * surprise, now, 0.25);
    this.filter.frequency.setTargetAtTime(600 + 1500 * surprise, now, 0.3);

    if (!moving || now - this.noteAt < STEP) return;
    const step = Math.min(9, Math.max(0, Math.floor((1 - y) * 10)));
    if (step === this.lastStep && now - this.noteAt < STEP * 2) return;
    this.lastStep = step;
    this.noteAt = now;
    const off = surprise > 0.6 ? 1 : 0;
    this.note(hz(12 + SCALE[step % 5] + 12 * Math.floor(step / 5) + off), x * 2 - 1, 0.09 + 0.06 * surprise);
  }

  /** A big miss: a low, muted knock. */
  miss(x: number, strength: number) {
    if (this.on) this.note(hz(-11), x * 2 - 1, 0.16 * Math.min(1, strength), 0.7);
  }

  private note(freq: number, pan: number, level: number, decay = 1.5) {
    const ac = this.ac!;
    const now = ac.currentTime;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    const panner = ac.createStereoPanner();
    panner.pan.value = Math.min(1, Math.max(-1, pan)) * 0.8;
    gain.connect(panner).connect(this.out);
    for (const [ratio, amount] of [[1, 1], [2, 0.25], [3, 0.08]]) {
      const osc = ac.createOscillator();
      osc.frequency.value = freq * ratio;
      const g = ac.createGain();
      g.gain.value = amount;
      osc.connect(g).connect(gain);
      osc.start(now);
      osc.stop(now + decay + 0.1);
    }
  }
}
